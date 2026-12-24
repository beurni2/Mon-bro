// Following a product in Le Prix du Jour, and stopping, on Studio's server (S02; cat §9.3; T1, T54, T65,
// T72). The page (./page.tsx) opens on the one the product takes now; the server action (./actions.ts)
// runs each step for the page's forms (./flow.tsx).
// - Following (the contract's followDailyPack) sends the trimmed reason against the version the page
//   read, so a record changed since is read again before it's compared: it needs no preview, since the
//   record already says what it lacks.
// - Stopping counts first what rests on the product (previewDailyPackStop), in counts only (T8), then
//   sends the preview's id with the reason (stopDailyPack). The preview counts down on the API's clock
//   (T1); one it no longer takes (PREVIEW_STALE, or NOT_FOUND) shows "Aperçu périmé", the reason kept.
// - Each has one Idempotency-Key, kept while its body is the same (src/command.ts keyFor), so a double
//   press or a retry after a lost answer gets the first receipt. A send that got no answer may have been
//   recorded: it stays in doubt (`unanswered`) until an answer to its own key settles it, and every
//   other end says so (`uncertain`).
// - A product already followed, or that can't be compared any more, one stopped by a colleague, and one
//   changed since it was read each say so; one the API doesn't show is missing (T7); FORBIDDEN shows the
//   refused state without signing out.
// Each step says when the session ended (401), which only the caller can act on.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import {
  call,
  type ApiResult,
  type DailyPackChangeBody,
  type DailyPackStopPreviewBody,
} from "../../../../../../src/api.ts";
import { idOf } from "../../../../../../src/catalog.ts";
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
  REASON_MAX,
  unansweredAfter,
  unansweredOf,
  uncertainIf,
} from "../../../../../../src/command.ts";
import { dailyUseOf } from "../../../../../../src/daily-pack.ts";
import { entryIdOf } from "../../../../../../src/entries.ts";
import type { StudioRole } from "../../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";

/** Why a step didn't go through, when the page stays where it was. */
export type Problem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  /** The product isn't there any more, or this account can't see it (T7). */
  | { readonly kind: "gone" };

/** A follow or a stop recorded, as the page shows it: the reason, who made it and when, in words. */
export interface Recorded {
  readonly followed: boolean;
  readonly reason: string;
  /** The operator's name, when the API gives one. */
  readonly name: string | null;
  readonly at: string;
}

/** A stop's preview as the page shows it: its id, its counts and its time left, with the time it was
 * made in words ("2 décembre à 08:40"). */
export interface Previewed {
  readonly body: Pick<DailyPackStopPreviewBody, "preview_id" | "affected" | "expires_at" | "server_time">;
  readonly at: string;
}

export type DailyOperation = "followDailyPack" | "previewDailyPackStop" | "stopDailyPack";

/** A form's command, its reason as typed, and what its last send came to. */
interface Sending {
  readonly command: CommandKey;
  readonly reason: string;
  /** True when it was sent without a reason the contract takes. */
  readonly reasonMissing?: true;
  readonly problem?: Problem;
  /** The key of a send that got no answer, "*" for several: it may have been recorded. */
  readonly unanswered?: string;
}

export type DailyState =
  /** To follow, against the version read. */
  | ({ readonly view: "follow"; readonly entryId: string; readonly version: number } & Sending)
  /** To stop, without a preview: the first one failed, and can be asked again. */
  | {
      readonly view: "start";
      readonly entryId: string;
      readonly problem?: Problem;
      /** The product is gone, and an earlier send that got no answer is still in doubt. */
      readonly uncertain?: true;
    }
  | ({ readonly view: "preview"; readonly entryId: string; readonly preview: Previewed } & Sending)
  | {
      readonly view: "stale";
      readonly entryId: string;
      /** The last preview, whose counts the page still shows; none when a new one failed. */
      readonly preview: Previewed | null;
      readonly reason: string;
      readonly problem?: Problem;
      readonly uncertain?: true;
    }
  /** Nothing to send from here: the product changed since it was read (`changed`, the reason kept),
   * is followed already or can't be compared any more (`already`), or isn't followed (`stopped`). */
  | {
      readonly view: "decided";
      readonly why: "changed" | "already" | "stopped";
      readonly reason: string;
      readonly uncertain?: true;
    }
  | { readonly view: "recorded"; readonly recorded: Recorded }
  | {
      readonly view: "refused";
      readonly operation: DailyOperation;
      readonly roles: readonly StudioRole[] | null;
      /** The refusal's request id, for an administrator to look up. */
      readonly reference: string;
      /** An earlier send that got no answer is still in doubt. */
      readonly uncertain?: true;
    };

/** A step's result: the next state, or the session's end. */
export type Outcome = { readonly ended: true } | { readonly ended: false; readonly state: DailyState };

/** A reason as kept between steps: what was typed, up to a little more than the contract takes, so
 * a reason too long is refused as such rather than cut. */
const KEPT_MAX = REASON_MAX + 100;

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

/** The form that follows the product, against the version its page read. */
export const followOf = (entryId: string, version: number): DailyState => ({
  view: "follow",
  entryId,
  version,
  command: { key: randomUUID(), sentFor: null },
  reason: "",
});

/** A preview rebuilt from its checked fields only (the API's answer, or what the browser sent back), or
 * null. */
function previewedOf(value: unknown): Previewed | null {
  if (!isRecord(value) || !isText(value["at"], 64) || !isRecord(value["body"])) return null;
  const body = value["body"];
  const previewId = idOf(body["preview_id"]);
  const affected = dailyUseOf(body["affected"]);
  const { expires_at: expiresAt, server_time: serverTime } = body;
  if (previewId === null || affected === null || !isText(expiresAt, 64) || !isText(serverTime, 64)) return null;
  return {
    body: { preview_id: previewId, affected, expires_at: expiresAt, server_time: serverTime },
    at: value["at"],
  };
}

/**
 * The step a form was sent from, as the browser sent it back (`useActionState` keeps it in the
 * page), checked before it's used, for the product the page shows; anything else, or anything
 * malformed, is null. The API still decides what a version or a preview id allows (T6).
 */
export function stateOf(value: unknown, entryId: string): DailyState | null {
  if (!isRecord(value) || value["entryId"] !== entryId) return null;
  if (value["view"] === "start") return { view: "start", entryId };
  const reason = value["reason"];
  if (!isText(reason, KEPT_MAX)) return null;
  if (value["view"] === "stale") {
    const doubt = value["uncertain"] === true;
    return { view: "stale", entryId, preview: previewedOf(value["preview"]), reason, ...uncertainIf(doubt) };
  }
  const command = commandOf(value["command"]);
  if (command === null) return null;
  const sending = { command, reason, ...unansweredOf(value["unanswered"]) };
  if (value["view"] === "follow") {
    const version = value["version"];
    if (!Number.isSafeInteger(version) || (version as number) < 1) return null;
    return { view: "follow", entryId, version: version as number, ...sending };
  }
  const preview = value["view"] === "preview" ? previewedOf(value["preview"]) : null;
  return preview === null ? null : { view: "preview", entryId, preview, ...sending };
}

/** The out-of-date step a preview becomes once its time ran out in the page: a new preview is asked
 * from there, with the reason typed (./actions.ts). */
export function staleFrom(from: Extract<DailyState, { view: "preview" }>, typed: string): DailyState {
  return {
    view: "stale",
    entryId: from.entryId,
    preview: from.preview,
    reason: clip(typed, KEPT_MAX),
    ...uncertainIf(from.unanswered !== undefined),
  };
}

function problemOf(result: Exclude<ApiResult<unknown>, { ok: true }>): Problem {
  return result.kind === "error" ? { kind: "refused", reference: result.error.request_id } : { kind: "unreachable" };
}

const next = (state: DailyState): Outcome => ({ ended: false, state });

async function refused(operation: DailyOperation, reference: string, doubt: boolean): Promise<Outcome> {
  return next({ view: "refused", operation, roles: await viewerRoles(), reference, ...uncertainIf(doubt) });
}

/** Previews stopping `entryId`'s follow. `from` is the step it was asked from: the start, or "Aperçu
 * périmé" (whose reason is kept, and whose doubt stays). */
export async function previewStop(
  from: DailyState,
  entryId: string,
  typed: string,
  token: string,
  mock: string | undefined,
): Promise<Outcome> {
  const reason = clip(typed, KEPT_MAX);
  const result = await call<DailyPackStopPreviewBody>("previewDailyPackStop", {
    method: "post",
    path: "/v1/studio/daily-pack-stop-previews",
    body: { variant_id: entryId },
    token,
    mock,
  });
  const doubt = from.view === "stale" && from.uncertain === true;
  // From "Aperçu périmé", it stays, with the reason and its doubt; otherwise the start says what failed.
  const failed = (problem: Problem): Outcome =>
    next(from.view === "stale" ? { ...from, reason, problem } : { view: "start", entryId, problem });
  if (result.ok) {
    // Only the fields the page shows go on (T9); a preview of another product than the one asked for,
    // or one Studio can't read, opens nothing.
    const at = isText(result.data.server_time, 64)
      ? formatDateTime(result.data.server_time, { now: result.data.server_time })
      : "";
    const preview = entryIdOf(result.data.entry.id) === entryId ? previewedOf({ body: result.data, at }) : null;
    if (preview === null) return failed({ kind: "unreachable" });
    return next({ view: "preview", entryId, preview, command: { key: randomUUID(), sentFor: null }, reason });
  }
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN") return refused("previewDailyPackStop", result.error.request_id, doubt);
    if (code === "STATE_CONFLICT") return next({ view: "decided", why: "stopped", reason, ...uncertainIf(doubt) });
    if (code === "NOT_FOUND") {
      return next({ view: "start", entryId, problem: { kind: "gone" }, ...uncertainIf(doubt) });
    }
  }
  return failed(problemOf(result));
}

type Sent = Extract<DailyState, { view: "follow" | "preview" }>;

/** Follows the product, or stops, as the form it came from says, with the reason typed. */
export async function send(
  from: Sent,
  typed: string,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
): Promise<Outcome> {
  const { entryId } = from;
  const following = from.view === "follow";
  const operation: DailyOperation = following ? "followDailyPack" : "stopDailyPack";
  const text = clip(typed, KEPT_MAX);
  const reason = cleanReason(text);
  const kept: Sent = following
    ? { view: "follow", entryId, version: from.version, command: from.command, reason: text }
    : { view: "preview", entryId, preview: from.preview, command: from.command, reason: text };
  if (reason === null) return next({ ...kept, ...unansweredOf(from.unanswered), reasonMissing: true });
  const body = following ? { reason } : { preview_id: from.preview.body.preview_id, reason };
  // The version is a header: another one, read since, is another command.
  const digest = await digestOf(following ? { ...body, version: from.version } : body);
  const command = await keyFor(from.command, digest, press);
  const result = await call<DailyPackChangeBody>(operation, {
    method: "post",
    path: following
      ? `/v1/studio/catalog-entries/${encodeURIComponent(entryId)}/daily-follows`
      : "/v1/studio/daily-pack-stops",
    body,
    token,
    idempotencyKey: command.key,
    ...(following ? { ifMatch: from.version } : {}),
    mock,
  });
  if (result.ok) {
    const { entry, followed, reason: recorded, by, changed_at: changedAt } = result.data;
    if (entry.id !== entryId || followed !== following) {
      // Not this change: nothing to show as done, and the send stays in doubt.
      const unanswered = unansweredAfter(from.unanswered, command.key, false, press);
      return next({ ...kept, ...unansweredOf(unanswered), command, problem: { kind: "unreachable" } });
    }
    const at = formatDateTime(changedAt, { now: result.answeredAt ?? changedAt });
    return next({
      view: "recorded",
      recorded: { followed, reason: recorded, name: by.display_name ?? null, at },
    });
  }
  // An answer to this key settles it, but a key conflict; a throttle leaves the doubt as it was
  // (src/command.ts answerOf).
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result), press);
  const unsure = uncertainIf(unanswered !== undefined);
  const stillDoubt = unansweredOf(unanswered);
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN") return refused(operation, result.error.request_id, unanswered !== undefined);
    if (from.view === "preview" && (code === "PREVIEW_STALE" || code === "NOT_FOUND")) {
      return next({ view: "stale", entryId, preview: from.preview, reason: text, ...unsure });
    }
    if (code === "VERSION_CONFLICT") return next({ view: "decided", why: "changed", reason: text, ...unsure });
    if (code === "STATE_CONFLICT") {
      return next({ view: "decided", why: following ? "already" : "stopped", reason: text, ...unsure });
    }
    if (code === "NOT_FOUND") return next({ ...kept, ...stillDoubt, command, problem: { kind: "gone" } });
    // Not expected (keyFor changes the key with the body), but a new key is the way out.
    if (code === "IDEMPOTENCY_MISMATCH") {
      const renewed = { key: randomUUID(), sentFor: null };
      return next({ ...kept, ...stillDoubt, command: renewed, problem: problemOf(result) });
    }
  }
  return next({ ...kept, ...stillDoubt, command, problem: problemOf(result) });
}
