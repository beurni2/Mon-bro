// « Suivi » on Studio's server, for a refund (S10) and a difference with the partner (S12; spec §17, §19; T1, T6, T7,
// T54): who follows it, and when they look again. `If-Match` and no key (the contract's operations are versioned, not
// idempotent): sent again after a lost answer, one that was recorded meets VERSION_CONFLICT, and the page then says that
// it may be the operator's own, and shows who follows it. With it, the refusals every step of the two pages shares.
import { call, type ApiResult } from "../../../src/api.ts";
import type { Press } from "../../../src/command.ts";
import { followBody, type Missing, type Typed } from "../../../src/follow.ts";
import type { StudioRole } from "../../../src/roles.ts";
import { viewerRoles } from "../../../src/viewer.ts";

/** How a step was refused, or left without an answer. */
export type Refusal =
  /** No answer, or not in words Studio reads: it may have been done. */
  | { readonly kind: "noAnswer" }
  /** The record changed since the page read it (VERSION_CONFLICT); `mine`, maybe by a follow-up of the
   * operator's that got no answer, which the page read again then shows. */
  | { readonly kind: "changed"; readonly mine?: true }
  /** Where it stands no longer allows this (STATE_CONFLICT). */
  | { readonly kind: "state" }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "forbidden"; readonly roles: readonly StudioRole[] | null; readonly reference: string };

export type FollowEnding =
  | Refusal
  | { readonly kind: "followed" }
  | { readonly kind: "missing"; readonly fields: readonly Missing[] }
  /** The date to look again is past by the API's clock. */
  | { readonly kind: "past" };

type Refused = Extract<ApiResult<unknown>, { ok: false }>;

/** The refusals every step shares; null for one that names a field of its own; "over" once the session has ended. */
export async function refusalOf(result: Refused): Promise<Refusal | "over" | null> {
  if (result.kind === "unreachable") return { kind: "noAnswer" };
  const { code, param, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return "over";
    case "FORBIDDEN":
      return { kind: "forbidden", roles: await viewerRoles(), reference };
    case "NOT_FOUND":
      return { kind: "gone" };
    case "VERSION_CONFLICT":
      return { kind: "changed" };
    case "STATE_CONFLICT":
      return { kind: "state" };
    default:
      return code === "INVALID_REQUEST" && param !== undefined ? null : { kind: "refused", reference };
  }
}

/** A refusal of what was typed: said at its field, or as a refusal when Studio has no such field. */
export function refusedField(
  result: Refused,
  fields: Readonly<Record<string, Missing>>,
): Extract<FollowEnding, { readonly kind: "missing" }> | Refusal {
  if (result.kind !== "error") return { kind: "noAnswer" };
  const field = fields[result.error.param ?? ""];
  return field === undefined
    ? { kind: "refused", reference: result.error.request_id }
    : { kind: "missing", fields: [field] };
}

/** How a follow-up ended; whether one may still have been recorded without the page knowing; and whether the record
 * is read again. */
export type Followed =
  | { readonly ended: true }
  | { readonly ended: false; readonly ending: FollowEnding; readonly doubt: boolean; readonly reread: boolean };

/** Follows a record; `inDoubt`, an earlier follow-up got no answer. */
export async function followRecord(
  operation: "followStudioRefund" | "followStudioDifference",
  path: string,
  { version, readAt, typed }: { readonly version: number; readonly readAt: string; readonly typed: Typed },
  { token, mock, press }: { readonly token: string; readonly mock: string | undefined; readonly press?: Press },
  inDoubt: boolean,
): Promise<Followed> {
  const end = (ending: FollowEnding, doubt: boolean, reread = false): Followed => ({
    ended: false,
    ending,
    doubt,
    reread,
  });
  const checked = followBody(typed, readAt);
  if ("missing" in checked) return end({ kind: "missing", fields: checked.missing }, inDoubt);
  const result = await call<unknown>(operation, {
    method: "post",
    path,
    body: checked.body,
    token,
    ifMatch: version,
    mock,
  });
  if (result.ok) return end({ kind: "followed" }, false, true);
  // Sent again by the browser itself, the first may have been recorded (app/use-step.ts).
  const doubt = inDoubt || press?.again === true;
  const refusal = await refusalOf(result);
  if (refusal === "over") return { ended: true };
  if (refusal === null) {
    return result.kind === "error" && result.error.param === "next_check_at"
      ? end({ kind: "past" }, doubt, true)
      : end(refusedField(result, { note: "note" }), doubt);
  }
  switch (refusal.kind) {
    case "noAnswer":
      return end(refusal, true);
    // Read again, the record shows who follows it, unless it's finished: nothing is left in doubt. One refused for
    // its state had the version read, which an earlier follow-up recorded would have moved.
    case "changed":
      return end(doubt ? { kind: "changed", mine: true } : refusal, false, true);
    case "state":
      return end(refusal, false, true);
    default:
      return end(refusal, doubt);
  }
}
