// S01's geography steps on Studio's server (spec §2, §19; ux §19, §27): preview a change, and apply
// it with the operator's reason. The server action (./actions.ts) runs them for the page's forms;
// the page (./page.tsx) runs the preview for a link from the history (F31's "Prévisualiser la
// désactivation"), since a preview changes nothing (the contract's previewGeographyChange).
// - A preview comes with a new Idempotency-Key for its change (T54).
// - The change sends the preview's id and the trimmed reason, with the key kept while the body is
//   the same (src/geography.ts keyFor), so a double press or a retry after a lost answer gets the
//   first receipt, never a second change.
// - A change that got no answer may have been made: the page says so, and a retry with the same
//   reason sends the same key, so it gets the first receipt (./flow.tsx ProblemPanel). It stays in
//   doubt until an answer to its own key settles it (`unanswered`, src/command.ts unansweredAfter),
//   so a refusal after the reason was edited, under another key, never says nothing changed.
// - A preview the API no longer takes (expired, out of date, or not this operator's) shows "Aperçu
//   périmé" (F29) with the reason kept, and the list read again: if the change is already in place
//   (made by another operator, or by a first attempt whose answer was lost), the page says so
//   rather than offering the opposite change (./flow.tsx StaleView). A preview of a change already
//   in place (the API's INVALID_REQUEST naming `action`: another operator made it, or the history's
//   way back was asked after a later change) goes to the same step, marked in place on the API's
//   word, so the page says so instead of showing a refusal. FORBIDDEN shows the refused state (F47)
//   without signing out.
// Each step says when the list must be read again (`reread`), and when the session ended (401),
// which only the caller can act on: an action forgets the session, a page goes through /deconnexion.
// Studio's server calls the API with the session's token; the page gets back only what it shows.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import { call, type ApiResult, type GeographyChangeBody, type GeographyPreviewBody } from "../../../../src/api.ts";
import { answerOf, clip, unansweredAfter, unansweredOf } from "../../../../src/command.ts";
import {
  cleanReason,
  digestOf,
  keyFor,
  REASON_MAX,
  type CommandKey,
  type GeographyAction,
} from "../../../../src/geography.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

/** Why a step didn't go through, when the page stays where it was. */
export type Problem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "gone" };

/** The change asked for: its action and the locality's or zone's id. */
export interface Picked {
  readonly action: GeographyAction;
  readonly targetId: string;
}

/** A preview as the page shows it, with the time it was made in words ("2 décembre à 08:40"). */
export interface Previewed {
  readonly body: GeographyPreviewBody;
  readonly at: string;
}

export type GeographyState =
  | { readonly view: "list"; readonly problem?: Problem }
  | {
      readonly view: "preview";
      readonly preview: Previewed;
      readonly command: CommandKey;
      /** The reason as typed, kept across a failed attempt. */
      readonly reason: string;
      /** True when the change was sent without a reason the contract takes (no JavaScript). */
      readonly reasonMissing?: boolean;
      /** The key of a change that got no answer and may have been made ("*" for several). */
      readonly unanswered?: string;
      readonly problem?: Problem;
    }
  | {
      readonly view: "stale";
      readonly picked: Picked;
      /** The last preview, whose counts F29 still shows; none when a new one failed. */
      readonly preview: Previewed | null;
      readonly reason: string;
      /** True when the API refused the preview as asking for the state the place already has:
       * the change is in place whatever the list read beside it says. */
      readonly inPlace?: true;
      readonly problem?: Problem;
    }
  | {
      readonly view: "applied";
      readonly change: GeographyChangeBody;
      readonly effectiveAt: string;
      readonly preview: Previewed;
    }
  | {
      readonly view: "refused";
      readonly picked: Picked;
      readonly operation: "previewGeographyChange" | "applyGeographyChange";
      readonly roles: readonly StudioRole[] | null;
      /** The refusal's request id, for an administrator to look up. */
      readonly reference: string;
    };

/** A step's result: the next state, or the session's end; and whether to read the list again. */
export type Outcome =
  { readonly ended: true } | { readonly ended: false; readonly state: GeographyState; readonly reread: boolean };

const ACTIONS: ReadonlySet<string> = new Set([
  "activate_locality",
  "deactivate_locality",
  "activate_zone",
  "archive_zone",
]);

/** Codes that mean the preview can't be applied any more: PREVIEW_STALE (expired, or the
 * geography changed since; the contract since PR #39), NOT_FOUND (gone, or another operator's),
 * and STATE_CONFLICT, which the contract answered for both before PR #39. */
const STALE: ReadonlySet<string> = new Set(["STATE_CONFLICT", "NOT_FOUND", "PREVIEW_STALE"]);

/** The list, the step every flow starts and ends at. */
export const LIST: GeographyState = { view: "list" };

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

function previewedOf(value: unknown): Previewed | null {
  if (!isRecord(value) || !isText(value["at"], 64) || !isRecord(value["body"])) return null;
  const body = value["body"];
  const impact = body["impact"];
  const branches = body["affected_branches"];
  const valid =
    isText(body["preview_id"], 128) &&
    ACTIONS.has(String(body["action"])) &&
    isText(body["target_id"], 128) &&
    isText(body["expires_at"], 64) &&
    isText(body["server_time"], 64) &&
    isRecord(impact) &&
    ["branches", "buyers", "open_requests"].every((key) => Number.isSafeInteger(impact[key])) &&
    Array.isArray(branches) &&
    branches.every(
      (branch) =>
        isRecord(branch) &&
        isText(branch["id"], 128) &&
        isText(branch["name"], 512) &&
        isRecord(branch["zone"]) &&
        isText(branch["zone"]["name"], 512),
    );
  return valid ? { body: body as unknown as GeographyPreviewBody, at: value["at"] } : null;
}

/**
 * The step a form was sent from, as the browser sent it back (`useActionState` keeps it in the
 * page, and in the form without JavaScript), checked before it's used: a change's preview, or the
 * stale preview it may retry from; anything else, or anything malformed, is the list. The API still
 * decides what a preview id allows (T6).
 */
export function stateOf(value: unknown): GeographyState {
  if (!isRecord(value)) return LIST;
  const reason = value["reason"];
  if (!isText(reason, REASON_MAX + 100)) return LIST;
  if (value["view"] === "preview") {
    const preview = previewedOf(value["preview"]);
    const command = value["command"];
    if (preview === null || !isRecord(command)) return LIST;
    const key = command["key"];
    const sentFor = command["sentFor"];
    if (!isText(key, 64) || !(sentFor === null || isText(sentFor, 64))) return LIST;
    return { view: "preview", preview, command: { key, sentFor }, reason, ...unansweredOf(value["unanswered"]) };
  }
  if (value["view"] === "stale" && isRecord(value["picked"])) {
    const picked = pickedOf(`${String(value["picked"]["action"])}:${String(value["picked"]["targetId"])}`);
    if (picked === null) return LIST;
    const stale = { view: "stale", picked, preview: previewedOf(value["preview"]), reason } as const;
    return value["inPlace"] === true ? { ...stale, inPlace: true } : stale;
  }
  return LIST;
}

/** "archive_zone:zone_pissy", as the page's buttons and links send it, or null. */
export function pickedOf(value: string | null | undefined): Picked | null {
  const match = /^([a-z_]{1,32}):([A-Za-z0-9_-]{1,64})$/u.exec(value ?? "");
  if (match === null || !ACTIONS.has(match[1] ?? "")) return null;
  return { action: match[1] as GeographyAction, targetId: match[2] ?? "" };
}

function problemOf(result: Exclude<ApiResult<unknown>, { ok: true }>): Problem {
  return result.kind === "error" ? { kind: "refused", reference: result.error.request_id } : { kind: "unreachable" };
}

const next = (state: GeographyState, reread = false): Outcome => ({ ended: false, state, reread });

async function refused(
  picked: Picked,
  operation: "previewGeographyChange" | "applyGeographyChange",
  reference: string,
) {
  return next({ view: "refused", picked, operation, roles: await viewerRoles(), reference });
}

/** Previews a change. `from` is the step it was asked from: the list, or "Aperçu périmé" (whose
 * reason is kept). */
export async function previewChange(
  from: GeographyState,
  picked: Picked,
  reason: string,
  token: string,
  mock: string | undefined,
): Promise<Outcome> {
  const kept = clip(reason, REASON_MAX);
  const result = await call<GeographyPreviewBody>("previewGeographyChange", {
    method: "post",
    path: "/v1/studio/geography-previews",
    body: { action: picked.action, target_id: picked.targetId },
    token,
    mock,
  });
  if (result.ok) {
    const preview = {
      body: result.data,
      at: formatDateTime(result.data.server_time, { now: result.data.server_time }),
    };
    return next({ view: "preview", preview, command: { key: randomUUID(), sentFor: null }, reason: kept });
  }
  const last = from.view === "stale" ? from.preview : from.view === "preview" ? from.preview : null;
  if (result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") return { ended: true };
    if (result.error.code === "FORBIDDEN") return refused(picked, "previewGeographyChange", result.error.request_id);
    // The locality or zone isn't there any more: the list is read again.
    if (result.error.code === "NOT_FOUND") return next({ view: "list", problem: { kind: "gone" } }, true);
    // Opening what's open or closing what's closed: "Changement déjà en place" with the history,
    // and nothing to confirm, on the API's word even if the list, read again behind it, lags.
    if (result.error.code === "INVALID_REQUEST" && result.error.param === "action") {
      return next({ view: "stale", picked, preview: last, reason: kept, inPlace: true }, true);
    }
  }
  // From the list, the list says what failed; from "Aperçu périmé", it stays, with the reason.
  const problem = problemOf(result);
  if (from.view === "list") return next({ view: "list", problem });
  return next({ view: "stale", picked, preview: last, reason: kept, problem });
}

/** Applies the preview the page shows, with the reason typed. */
export async function applyChange(
  from: Extract<GeographyState, { view: "preview" }>,
  typed: string,
  token: string,
  mock: string | undefined,
): Promise<Outcome> {
  const text = clip(typed, REASON_MAX + 100);
  const reason = cleanReason(text);
  const kept = { view: "preview", preview: from.preview, reason: text, ...unansweredOf(from.unanswered) } as const;
  if (reason === null) return next({ ...kept, command: from.command, reasonMissing: true });
  const body = { preview_id: from.preview.body.preview_id, reason };
  const command = keyFor(from.command, await digestOf(body), randomUUID);
  const result = await call<GeographyChangeBody>("applyGeographyChange", {
    method: "post",
    path: "/v1/studio/geography-changes",
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  if (result.ok) {
    const now = result.answeredAt ?? result.data.effective_at;
    const effectiveAt = formatDateTime(result.data.effective_at, { now });
    return next({ view: "applied", change: result.data, effectiveAt, preview: from.preview }, true);
  }
  const picked = { action: from.preview.body.action, targetId: from.preview.body.target_id };
  // An answer to this key settles it, but a key conflict; a throttle leaves the doubt as it was.
  const doubt = unansweredOf(unansweredAfter(from.unanswered, command.key, answerOf(result)));
  const stays = { view: "preview", preview: from.preview, reason: text, ...doubt } as const;
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN") return refused(picked, "applyGeographyChange", result.error.request_id);
    // The geography may have moved: the list is read again behind "Aperçu périmé".
    if (STALE.has(code)) return next({ view: "stale", picked, preview: from.preview, reason: text }, true);
    // Not expected (keyFor changes the key with the body), but a new key is the way out.
    if (code === "IDEMPOTENCY_MISMATCH") {
      return next({ ...stays, command: { key: randomUUID(), sentFor: null }, problem: problemOf(result) });
    }
  }
  return next({ ...stays, command, problem: problemOf(result) });
}
