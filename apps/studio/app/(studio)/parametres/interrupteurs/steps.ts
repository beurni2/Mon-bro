// S14's switch steps on Studio's server (spec §19; ux §19, §27; T1, T44, T54): preview turning a
// feature on or off at a scope, or an AI workflow for Mon Bro as a whole (ai §17; AI_LOCKED outside
// `dev`, FQ59), and apply it with the operator's reason. The server action
// (./actions.ts) runs them for the page's forms; the page (./page.tsx) runs the preview for a link
// from the history (F46's "Prévisualiser le retour en arrière"), since a preview changes nothing
// (the contract's previewFeatureSwitch).
// - A preview comes with a new Idempotency-Key for its change (T54), and the switch's state before
//   it, from the list read beside it: a change doesn't always flip a switch (another operator may
//   have moved it since the page was shown), so the page never infers it. A switch asked for that is
//   already in place there gets "Changement déjà en place" instead, with nothing to confirm: when
//   the list says so, or when the API refuses the preview as asking for the state the switch
//   already has (INVALID_REQUEST naming `enabled`, the api lane's answer for its slice 7).
// - The change sends the preview's id and the trimmed reason, with the key kept while the body is
//   the same (src/command.ts keyFor), so a double press or a retry after a lost answer gets the
//   first receipt, never a second change.
// - A change that got no answer may have been made: the page says so, and a retry with the same
//   reason sends the same key. Until an answer to that key settles it, the attempt stays in doubt
//   (`unanswered`, src/command.ts unansweredAfter), and the page doesn't show the preview out of
//   date when its time runs out, so the retry keeps its key (./flow.tsx).
// - A preview the API no longer takes (expired, or the switch changed since: PREVIEW_STALE; another
//   operator's, or purged: NOT_FOUND) shows "Aperçu périmé" with the reason kept, and the list
//   read again: if the switch asked for is already in place (another operator's change, or a first
//   attempt whose answer was lost), the page says so rather than offering it again.
// - Paid joins turned on outside `dev` are refused at the preview, before any reason is typed, and
//   again at the change (PAID_JOINS_LOCKED, T44): "Activation bloquée"; so is an AI workflow turned
//   on outside `dev` (AI_LOCKED, FQ59). FORBIDDEN shows the refused state (F47) without signing out.
// Each step says when the list must be read again (`reread`), and when the session ended (401),
// which only the caller can act on: an action forgets the session, a page goes through /deconnexion.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import {
  call,
  type ApiResult,
  type FeatureSwitchChangeBody,
  type FeatureSwitchListBody,
  type FeatureSwitchPreviewBody,
} from "../../../../src/api.ts";
import { idOf } from "../../../../src/catalog.ts";
import {
  answerOf,
  cleanReason,
  clip,
  commandOf,
  digestOf,
  keyFor,
  REASON_MAX,
  unansweredAfter,
  unansweredOf,
  type CommandKey,
} from "../../../../src/command.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { before, pickFrom, pickOf, type Pick } from "../../../../src/switches.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

/** Why a step didn't go through, when the page stays where it was. */
export type Problem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "gone" };

/** A preview as the page shows it, with the time it was made in words ("2 décembre à 08:40"). */
export interface Previewed {
  readonly body: FeatureSwitchPreviewBody;
  readonly at: string;
}

export type SwitchOperation = "previewFeatureSwitch" | "applyFeatureSwitch";

/** The switch at the preview's scope before the change, as the list read beside the preview said:
 * on or off, "none" when no switch is set there yet; null when the list couldn't be read. */
export type Before = boolean | "none" | null;

export type SwitchState =
  | { readonly view: "list"; readonly problem?: Problem }
  | {
      readonly view: "preview";
      readonly preview: Previewed;
      readonly before: Before;
      readonly command: CommandKey;
      /** The reason as typed, kept across a failed attempt. */
      readonly reason: string;
      /** True when the change was sent without a reason the contract takes (no JavaScript). */
      readonly reasonMissing?: boolean;
      readonly problem?: Problem;
      /** The key of an attempt that got no answer, "*" for several: it may have been applied. */
      readonly unanswered?: string;
    }
  | {
      readonly view: "stale";
      readonly pick: Pick;
      /** The last preview, whose counts the page still shows; none when a new one failed. */
      readonly preview: Previewed | null;
      readonly reason: string;
      readonly problem?: Problem;
    }
  /** The switch asked for is already in place: nothing to change. */
  | { readonly view: "unchanged"; readonly pick: Pick }
  | { readonly view: "locked"; readonly pick: Pick }
  | {
      readonly view: "applied";
      readonly change: FeatureSwitchChangeBody;
      readonly effectiveAt: string;
      readonly preview: Previewed;
      readonly before: Before;
    }
  | {
      readonly view: "refused";
      readonly pick: Pick;
      readonly operation: SwitchOperation;
      readonly roles: readonly StudioRole[] | null;
      /** The refusal's request id, for an administrator to look up. */
      readonly reference: string;
    };

/** A step's result: the next state, or the session's end; and whether to read the list again. */
export type Outcome =
  { readonly ended: true } | { readonly ended: false; readonly state: SwitchState; readonly reread: boolean };

/** The list, the step every flow starts and ends at. */
export const LIST: SwitchState = { view: "list" };

/** A reason kept a little past the contract's length, so the page can say it's too long. */
const KEPT_MAX = REASON_MAX + 100;

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;
const count = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : null;
const beforeOf = (value: unknown): Before => (typeof value === "boolean" || value === "none" ? value : null);

/** A preview as the browser sent it back, rebuilt from its checked fields only, or null. */
function previewedOf(value: unknown): Previewed | null {
  if (!isRecord(value) || !isText(value["at"], 64) || !isRecord(value["body"])) return null;
  const body = value["body"];
  const impact = isRecord(body["impact"]) ? body["impact"] : {};
  const previewId = idOf(body["preview_id"]);
  const scopeId = idOf(body["scope_id"]);
  const branches = count(impact["branches"]);
  const buyers = count(impact["buyers"]);
  const requests = count(impact["open_requests"]);
  const { scope_name: name, enabled, expires_at: expiresAt, server_time: serverTime } = body;
  if (previewId === null || scopeId === null || typeof enabled !== "boolean") return null;
  // A market feature at one of its scopes, or an AI workflow at the platform alone (pickOf).
  const pick = pickOf(`${String(body["key"])}:${String(body["scope"])}:${scopeId}:${enabled ? "on" : "off"}`);
  if (pick === null) return null;
  const { key, scope } = pick;
  if (branches === null || buyers === null || requests === null || !isText(name, 512)) return null;
  if (!isText(expiresAt, 64) || !isText(serverTime, 64)) return null;
  const zone = isRecord(body["scope_zone"]) ? body["scope_zone"] : null;
  const zoneId = zone === null ? null : idOf(zone["id"]);
  const scopeZone =
    zone !== null && zoneId !== null && isText(zone["name"], 512) ? { id: zoneId, name: zone["name"] } : null;
  return {
    body: {
      preview_id: previewId,
      key,
      scope,
      scope_id: scopeId,
      scope_name: name,
      ...(scopeZone === null ? {} : { scope_zone: scopeZone }),
      enabled,
      impact: { branches, buyers, open_requests: requests },
      expires_at: expiresAt,
      server_time: serverTime,
    },
    at: value["at"],
  };
}

/**
 * The step a form was sent from, as the browser sent it back (`useActionState` keeps it in the
 * page), checked before it's used: a change's preview, or the stale preview it may retry from;
 * anything else, or anything malformed, is the list. The API still decides what a preview id
 * allows (T6).
 */
export function stateOf(value: unknown): SwitchState {
  if (!isRecord(value)) return LIST;
  const reason = value["reason"];
  if (!isText(reason, KEPT_MAX)) return LIST;
  if (value["view"] === "preview") {
    const preview = previewedOf(value["preview"]);
    const command = commandOf(value["command"]);
    if (preview === null || command === null) return LIST;
    const was = beforeOf(value["before"]);
    return { view: "preview", preview, before: was, command, reason, ...unansweredOf(value["unanswered"]) };
  }
  if (value["view"] === "stale" && isRecord(value["pick"])) {
    const sent = value["pick"];
    const pick = pickOf(
      `${String(sent["key"])}:${String(sent["scope"])}:${String(sent["scopeId"])}:${sent["enabled"] === true ? "on" : "off"}`,
    );
    if (pick === null || typeof sent["enabled"] !== "boolean") return LIST;
    return { view: "stale", pick, preview: previewedOf(value["preview"]), reason };
  }
  return LIST;
}

function problemOf(result: Exclude<ApiResult<unknown>, { ok: true }>): Problem {
  return result.kind === "error" ? { kind: "refused", reference: result.error.request_id } : { kind: "unreachable" };
}

const next = (state: SwitchState, reread = false): Outcome => ({ ended: false, state, reread });

async function refused(pick: Pick, operation: SwitchOperation, reference: string): Promise<Outcome> {
  return next({ view: "refused", pick, operation, roles: await viewerRoles(), reference });
}

/** Previews a switch. `from` is the step it was asked from: the list, a preview whose time ran out
 * in the page, or "Aperçu périmé" (whose reason is kept). */
export async function previewSwitch(
  from: SwitchState,
  pick: Pick,
  typed: string,
  token: string,
  mock: string | undefined,
): Promise<Outcome> {
  const reason = clip(typed, KEPT_MAX);
  // The list is read beside the preview, for the switch's state before it (both change nothing).
  const [result, listed] = await Promise.all([
    call<FeatureSwitchPreviewBody>("previewFeatureSwitch", {
      method: "post",
      path: "/v1/studio/feature-switch-previews",
      body: { key: pick.key, scope: pick.scope, scope_id: pick.scopeId, enabled: pick.enabled },
      token,
      mock,
    }),
    call<FeatureSwitchListBody>("listFeatureSwitches", {
      method: "get",
      path: "/v1/studio/feature-switches",
      token,
      mock,
    }),
  ]);
  if (result.ok) {
    // The switch as the preview names it, which is what the change would set.
    const previewed = pickFrom(result.data);
    const was = listed.ok ? before(listed.data, previewed) : null;
    // Already in place (another operator's change, or the new switch's form asking for the state
    // that's set): nothing to confirm, and the list is read again so the page shows it.
    if (was === previewed.enabled) return next({ view: "unchanged", pick: previewed }, true);
    const preview = {
      body: result.data,
      at: formatDateTime(result.data.server_time, { now: result.data.server_time }),
    };
    return next({ view: "preview", preview, before: was, command: { key: randomUUID(), sentFor: null }, reason });
  }
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN") return refused(pick, "previewFeatureSwitch", result.error.request_id);
    if (code === "PAID_JOINS_LOCKED" || code === "AI_LOCKED") return next({ view: "locked", pick });
    // The switch already has the state asked for at that scope.
    if (code === "INVALID_REQUEST" && result.error.param === "enabled") return next({ view: "unchanged", pick }, true);
    // The scope isn't there any more: the list is read again.
    if (code === "NOT_FOUND") return next({ view: "list", problem: { kind: "gone" } }, true);
  }
  // From the list, the list says what failed; from a preview or "Aperçu périmé", the out-of-date
  // step stays, with the reason.
  const problem = problemOf(result);
  if (from.view === "list") return next({ view: "list", problem });
  const last = from.view === "stale" || from.view === "preview" ? from.preview : null;
  return next({ view: "stale", pick, preview: last, reason, problem });
}

/** Applies the preview the page shows, with the reason typed. */
export async function applySwitch(
  from: Extract<SwitchState, { view: "preview" }>,
  typed: string,
  token: string,
  mock: string | undefined,
): Promise<Outcome> {
  const text = clip(typed, KEPT_MAX);
  const reason = cleanReason(text);
  const doubt = from.unanswered === undefined ? {} : { unanswered: from.unanswered };
  const kept = { view: "preview", preview: from.preview, before: from.before, reason: text } as const;
  if (reason === null) return next({ ...kept, ...doubt, command: from.command, reasonMissing: true });
  const body = { preview_id: from.preview.body.preview_id, reason };
  const command = keyFor(from.command, await digestOf(body), randomUUID);
  const result = await call<FeatureSwitchChangeBody>("applyFeatureSwitch", {
    method: "post",
    path: "/v1/studio/feature-switch-changes",
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  if (result.ok) {
    const now = result.answeredAt ?? result.data.effective_at;
    const effectiveAt = formatDateTime(result.data.effective_at, { now });
    const applied = { change: result.data, effectiveAt, preview: from.preview, before: from.before };
    return next({ view: "applied", ...applied }, true);
  }
  const pick = pickFrom(from.preview.body);
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result));
  const stillDoubt = unanswered === undefined ? {} : { unanswered };
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN") return refused(pick, "applyFeatureSwitch", result.error.request_id);
    if (code === "PAID_JOINS_LOCKED" || code === "AI_LOCKED") return next({ view: "locked", pick });
    // The switches may have moved: the list is read again behind "Aperçu périmé", which says when
    // the switch asked for is already in place.
    if (code === "PREVIEW_STALE" || code === "NOT_FOUND") {
      return next({ view: "stale", pick, preview: from.preview, reason: text }, true);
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
