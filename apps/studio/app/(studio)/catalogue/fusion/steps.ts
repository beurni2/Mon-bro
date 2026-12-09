// S02's merge of a duplicate variant into another, on Studio's server (spec §19, §24, §26; ux §27;
// T1, T22, T54, T59): preview what the merge touches, then merge with the operator's reason. The
// server action (./actions.ts) runs them for the page's forms (./flow.tsx).
// - A preview (the contract's previewVariantMerge) changes nothing; it comes with a new
//   Idempotency-Key for its merge (T54) and the time it stays valid, counted down on the API's
//   clock (T1).
// - The merge sends the preview's id and the trimmed reason (the contract's PreviewApplication),
//   once F51's three checks are ticked (src/catalog.ts mergeBody), with the key kept while the body
//   is the same (src/command.ts keyFor): a double press or a retry after a lost answer gets the
//   first receipt, never a second merge.
// - A merge that got no answer may have been made: the page says so, and a retry with nothing
//   changed sends the same key (./flow.tsx ProblemPanel).
// - A preview the API no longer takes (expired, out of date, or not this operator's: PREVIEW_STALE
//   or NOT_FOUND) shows "Aperçu périmé" with the reason kept; units reserved or pooled on the
//   duplicate (UNITS_COMMITTED, at the preview or at the merge) show "Fusion bloquée" (handoff 2's
//   F35). FORBIDDEN shows the refused state (F47) without signing out.
// Each step says when the page must be read again (`reread`), and when the session ended (401),
// which only the caller can act on.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import { call, type ApiResult, type MergeBody, type MergePreviewBody } from "../../../../src/api.ts";
import { idOf, MERGE_CHECKS, mergeBody, type MergeCheck, type MergeMissing } from "../../../../src/catalog.ts";
import { clip, commandOf, digestOf, keyFor, REASON_MAX, type CommandKey } from "../../../../src/command.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

/** Why a step didn't go through, when the page stays where it was. */
export type Problem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "gone" };

/** A preview as the page shows it, with the time it was made in words ("2 décembre à 08:40"). */
export interface Previewed {
  readonly body: MergePreviewBody;
  readonly at: string;
}

export type MergeState =
  | { readonly view: "choose"; readonly problem?: Problem }
  | {
      readonly view: "preview";
      readonly preview: Previewed;
      readonly command: CommandKey;
      /** The reason as typed, kept across a failed attempt. */
      readonly reason: string;
      /** F51's checks ticked, kept across a failed attempt. */
      readonly checks: readonly MergeCheck[];
      /** What the merge still lacks, after a send without it. */
      readonly missing?: readonly MergeMissing[];
      readonly problem?: Problem;
    }
  | {
      readonly view: "stale";
      readonly source: string;
      readonly target: string;
      /** The last preview, whose counts the page still shows; none when a new one failed. */
      readonly preview: Previewed | null;
      readonly reason: string;
      readonly problem?: Problem;
    }
  | { readonly view: "blocked"; readonly source: string; readonly target: string }
  | {
      readonly view: "merged";
      readonly merge: MergeBody;
      /** When it took effect, in words. */
      readonly at: string;
    }
  | {
      readonly view: "refused";
      readonly operation: "previewVariantMerge" | "mergeVariants";
      readonly roles: readonly StudioRole[] | null;
      /** The refusal's request id, for an administrator to look up. */
      readonly reference: string;
    };

/** A step's result: the next state, or the session's end; and whether to read the page again. */
export type Outcome =
  { readonly ended: true } | { readonly ended: false; readonly state: MergeState; readonly reread: boolean };

/** The choice of the two variants, the step every merge starts and ends at. */
export const CHOOSE: MergeState = { view: "choose" };

/** A reason as kept between steps: what was typed, up to a little more than the contract takes. */
const KEPT_MAX = REASON_MAX + 100;

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;
const isRef = (value: unknown) => isRecord(value) && isText(value["id"], 128) && isText(value["label"], 512);

/** The checks a form sent, each once, in F51's order. */
export function checksOf(sent: readonly unknown[]): MergeCheck[] {
  return MERGE_CHECKS.filter((check) => sent.includes(check));
}

function previewedOf(value: unknown): Previewed | null {
  if (!isRecord(value) || !isText(value["at"], 64) || !isRecord(value["body"])) return null;
  const body = value["body"];
  const affected = body["affected"];
  const valid =
    isText(body["preview_id"], 128) &&
    isRef(body["source"]) &&
    isRef(body["target"]) &&
    isRecord(affected) &&
    ["branches", "stock_lines", "units"].every((key) => Number.isSafeInteger(affected[key])) &&
    isText(body["expires_at"], 64) &&
    isText(body["server_time"], 64);
  return valid ? { body: body as unknown as MergePreviewBody, at: value["at"] } : null;
}

/**
 * The step a form was sent from, as the browser sent it back (`useActionState` keeps it in the
 * page), checked before it's used: a merge's preview, or the stale preview it may retry from;
 * anything else, or anything malformed, is the choice. The API still decides what a preview id
 * allows (T6).
 */
export function stateOf(value: unknown): MergeState {
  if (!isRecord(value) || !isText(value["reason"], KEPT_MAX)) return CHOOSE;
  const reason = value["reason"];
  if (value["view"] === "preview") {
    const preview = previewedOf(value["preview"]);
    const command = commandOf(value["command"]);
    const checks = value["checks"];
    if (preview === null || command === null || !Array.isArray(checks)) return CHOOSE;
    return { view: "preview", preview, command, reason, checks: checksOf(checks) };
  }
  if (value["view"] === "stale") {
    const source = idOf(value["source"]);
    const target = idOf(value["target"]);
    if (source === null || target === null) return CHOOSE;
    return { view: "stale", source, target, preview: previewedOf(value["preview"]), reason };
  }
  return CHOOSE;
}

function problemOf(result: Exclude<ApiResult<unknown>, { ok: true }>): Problem {
  return result.kind === "error" ? { kind: "refused", reference: result.error.request_id } : { kind: "unreachable" };
}

const next = (state: MergeState, reread = false): Outcome => ({ ended: false, state, reread });

async function refused(operation: "previewVariantMerge" | "mergeVariants", reference: string): Promise<Outcome> {
  return next({ view: "refused", operation, roles: await viewerRoles(), reference });
}

/** Previews merging `source` into `target`. `from` is the step it was asked from: the choice, or
 * "Aperçu périmé" (whose reason is kept). */
export async function previewMerge(
  from: MergeState,
  source: string,
  target: string,
  typed: string,
  token: string,
  mock: string | undefined,
): Promise<Outcome> {
  const reason = clip(typed, KEPT_MAX);
  const result = await call<MergePreviewBody>("previewVariantMerge", {
    method: "post",
    path: "/v1/studio/variant-merge-previews",
    body: { source_variant_id: source, target_variant_id: target },
    token,
    mock,
  });
  if (result.ok) {
    const preview = {
      body: result.data,
      at: formatDateTime(result.data.server_time, { now: result.data.server_time }),
    };
    return next({ view: "preview", preview, command: { key: randomUUID(), sentFor: null }, reason, checks: [] });
  }
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN") return refused("previewVariantMerge", result.error.request_id);
    if (code === "UNITS_COMMITTED") return next({ view: "blocked", source, target }, true);
    // A variant gone or merged meanwhile: the page reads both again.
    if (code === "NOT_FOUND") return next({ view: "choose", problem: { kind: "gone" } }, true);
  }
  // From the choice, the choice says what failed; from "Aperçu périmé", it stays, with the reason.
  const problem = problemOf(result);
  if (from.view === "stale") return next({ ...from, reason, problem });
  return next({ view: "choose", problem });
}

/** Merges the preview the page shows, once F51's checks are ticked, with the reason typed. */
export async function applyMerge(
  from: Extract<MergeState, { view: "preview" }>,
  checks: readonly MergeCheck[],
  typed: string,
  token: string,
  mock: string | undefined,
): Promise<Outcome> {
  const text = clip(typed, KEPT_MAX);
  const kept = { view: "preview", preview: from.preview, reason: text, checks } as const;
  const checked = mergeBody(from.preview.body.preview_id, checks, text);
  if ("missing" in checked) return next({ ...kept, command: from.command, missing: checked.missing });
  const { body } = checked;
  const command = keyFor(from.command, await digestOf(body), randomUUID);
  const result = await call<MergeBody>("mergeVariants", {
    method: "post",
    path: "/v1/studio/variant-merges",
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  if (result.ok) {
    const at = formatDateTime(result.data.merged_at, { now: result.answeredAt ?? result.data.merged_at });
    return next({ view: "merged", merge: result.data, at }, true);
  }
  const source = from.preview.body.source.id;
  const target = from.preview.body.target.id;
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN") return refused("mergeVariants", result.error.request_id);
    if (code === "PREVIEW_STALE" || code === "NOT_FOUND") {
      return next({ view: "stale", source, target, preview: from.preview, reason: text }, true);
    }
    if (code === "UNITS_COMMITTED") return next({ view: "blocked", source, target }, true);
    // Not expected (keyFor changes the key with the body), but a new key is the way out.
    if (code === "IDEMPOTENCY_MISMATCH") {
      return next({ ...kept, command: { key: randomUUID(), sentFor: null }, problem: problemOf(result) });
    }
  }
  return next({ ...kept, command, problem: problemOf(result) });
}
