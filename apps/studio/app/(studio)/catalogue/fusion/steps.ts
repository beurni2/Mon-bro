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
//   changed sends the same key (./flow.tsx ProblemPanel), whose answer settles it. Until then the
//   attempt stays in doubt (`unanswered`, src/command.ts unansweredAfter): an out-of-date or
//   blocked answer to another key (the reason edited since) can't prove that nothing was merged,
//   so the page then says the merge may have been made (`uncertain`).
// - A preview the API no longer takes (expired, out of date, or not this operator's: PREVIEW_STALE
//   or NOT_FOUND) shows "Aperçu périmé" with the reason kept; units reserved or pooled on the
//   duplicate (UNITS_COMMITTED, at the preview or at the merge) show "Fusion bloquée" (handoff 2's
//   F35). Units the product kept can't take (INVALID_REQUEST on `source_variant_id`, `unfit`) have
//   their own sentence. FORBIDDEN shows the refused state (F47) without signing out.
// Each step says when the page must be read again (`reread`), and when the session ended (401),
// which only the caller can act on.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import { call, type ApiResult, type MergeBody, type MergePreviewBody } from "../../../../src/api.ts";
import { idOf, MERGE_CHECKS, mergeBody, type MergeCheck, type MergeMissing } from "../../../../src/catalog.ts";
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
  uncertainIf,
} from "../../../../src/command.ts";
import { dailyUseOf } from "../../../../src/daily-pack.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

/** Why a step didn't go through, when the page stays where it was. */
export type Problem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "gone" }
  /** Units of the duplicate the product kept can't take: in a condition it isn't sold in, or too many. */
  | { readonly kind: "unfit" };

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
      /** The key of an attempt at this preview that got no answer, "*" for several: it may have
       * been applied. */
      readonly unanswered?: string;
    }
  | {
      readonly view: "stale";
      readonly source: string;
      readonly target: string;
      /** The last preview, whose counts the page still shows; none when a new one failed. */
      readonly preview: Previewed | null;
      readonly reason: string;
      readonly problem?: Problem;
      readonly uncertain?: true;
    }
  | {
      readonly view: "blocked";
      readonly source: string;
      readonly target: string;
      readonly uncertain?: true;
    }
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
      /** An earlier send that got no answer is still in doubt. */
      readonly uncertain?: true;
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

/** A variant's id and label, as the browser sent them back, or null. */
function refOf(value: unknown): { id: string; label: string } | null {
  if (!isRecord(value) || !isText(value["label"], 512)) return null;
  const id = idOf(value["id"]);
  return id === null ? null : { id, label: value["label"] };
}

const count = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : null;

/** The checks a form sent, each once, in F51's order. */
export function checksOf(sent: readonly unknown[]): MergeCheck[] {
  return MERGE_CHECKS.filter((check) => sent.includes(check));
}

/** A preview as the browser sent it back, rebuilt from its checked fields only, or null. */
function previewedOf(value: unknown): Previewed | null {
  if (!isRecord(value) || !isText(value["at"], 64) || !isRecord(value["body"])) return null;
  const body = value["body"];
  const affected = isRecord(body["affected"]) ? body["affected"] : {};
  const previewId = idOf(body["preview_id"]);
  const source = refOf(body["source"]);
  const target = refOf(body["target"]);
  const branches = count(affected["branches"]);
  const lines = count(affected["stock_lines"]);
  const units = count(affected["units"]);
  const registrations = count(affected["registrations"]);
  const doubled = count(affected["registrations_doubled"]);
  const ended = count(affected["registrations_ended"]);
  const requests = count(affected["open_requests"]);
  const offers = count(affected["open_offers"]);
  const buyingPlans = count(affected["open_buying_plans"]);
  const daily = dailyUseOf(affected["daily_pack"]);
  const expiresAt = body["expires_at"];
  const serverTime = body["server_time"];
  if (previewId === null || source === null || target === null || branches === null || lines === null) return null;
  if (units === null || !isText(expiresAt, 64) || !isText(serverTime, 64)) return null;
  return {
    body: {
      preview_id: previewId,
      source,
      target,
      affected: {
        branches,
        stock_lines: lines,
        units,
        ...(registrations === null ? {} : { registrations }),
        ...(doubled === null ? {} : { registrations_doubled: doubled }),
        ...(ended === null ? {} : { registrations_ended: ended }),
        ...(requests === null ? {} : { open_requests: requests }),
        ...(offers === null ? {} : { open_offers: offers }),
        ...(buyingPlans === null ? {} : { open_buying_plans: buyingPlans }),
        ...(daily === null ? {} : { daily_pack: daily }),
      },
      expires_at: expiresAt,
      server_time: serverTime,
    },
    at: value["at"],
  };
}

/** The browser's `uncertain` flag: only `true` counts. */
const uncertainOf = (value: unknown): { uncertain?: true } => (value === true ? { uncertain: true } : {});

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
    return {
      view: "preview",
      preview,
      command,
      reason,
      checks: checksOf(checks),
      ...unansweredOf(value["unanswered"]),
    };
  }
  if (value["view"] === "stale") {
    const source = idOf(value["source"]);
    const target = idOf(value["target"]);
    if (source === null || target === null) return CHOOSE;
    return {
      view: "stale",
      source,
      target,
      preview: previewedOf(value["preview"]),
      reason,
      ...uncertainOf(value["uncertain"]),
    };
  }
  return CHOOSE;
}

/** The out-of-date step a preview becomes once its time ran out in the page: a new preview is asked
 * from there, with the reason typed (./actions.ts). */
export function staleFrom(from: Extract<MergeState, { view: "preview" }>, typed: string): MergeState {
  return {
    view: "stale",
    source: from.preview.body.source.id,
    target: from.preview.body.target.id,
    preview: from.preview,
    reason: clip(typed, KEPT_MAX),
    ...uncertainIf(from.unanswered !== undefined),
  };
}

function problemOf(result: Exclude<ApiResult<unknown>, { ok: true }>): Problem {
  if (
    result.kind === "error" &&
    result.error.code === "INVALID_REQUEST" &&
    result.error.param === "source_variant_id"
  ) {
    return { kind: "unfit" };
  }
  return result.kind === "error" ? { kind: "refused", reference: result.error.request_id } : { kind: "unreachable" };
}

const next = (state: MergeState, reread = false): Outcome => ({ ended: false, state, reread });

async function refused(
  operation: "previewVariantMerge" | "mergeVariants",
  reference: string,
  doubt: boolean,
): Promise<Outcome> {
  return next({ view: "refused", operation, roles: await viewerRoles(), reference, ...uncertainIf(doubt) });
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
    if (code === "FORBIDDEN") {
      return refused("previewVariantMerge", result.error.request_id, from.view === "stale" && from.uncertain === true);
    }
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
  press: Press = pressOf(null),
): Promise<Outcome> {
  const text = clip(typed, KEPT_MAX);
  const kept = { view: "preview", preview: from.preview, reason: text, checks } as const;
  const doubt = from.unanswered === undefined ? {} : { unanswered: from.unanswered };
  const checked = mergeBody(from.preview.body.preview_id, checks, text);
  if ("missing" in checked) return next({ ...kept, ...doubt, command: from.command, missing: checked.missing });
  const { body } = checked;
  const command = await keyFor(from.command, await digestOf(body), press);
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
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result), press);
  const unsure = uncertainIf(unanswered !== undefined);
  const stillDoubt = unanswered === undefined ? {} : { unanswered };
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN") return refused("mergeVariants", result.error.request_id, unanswered !== undefined);
    if (code === "PREVIEW_STALE" || code === "NOT_FOUND") {
      return next({ view: "stale", source, target, preview: from.preview, reason: text, ...unsure }, true);
    }
    if (code === "UNITS_COMMITTED") return next({ view: "blocked", source, target, ...unsure }, true);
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
