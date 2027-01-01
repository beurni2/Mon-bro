// S06's three acts on Studio's server (spec §12, §19; ux §20; studio §15; FQ143; A14; T6, T7, T36, T54), run by the
// server action (./actions.ts) for the page of each (./act.tsx): stopping new places, opening them again, cancelling
// the plan (decideStudioCampaign), each with its reason, until the plan's result is fixed. Never a price, a date or a
// place.
// - One Idempotency-Key while the plan, the act, the reason and those figures are the same (src/command.ts keyFor): a double press, or
//   a retry after a lost answer, gets the first receipt, never a second decision. With no answer the page says that it
//   may be made, and stays in doubt until that key is answered (`unanswered`).
// - A cancellation says what the page said it gives back (`seen`). PREVIEW_STALE: it would give back more now, and
//   nothing was cancelled, by this send or by an earlier one without an answer, since a cancelled plan says
//   STATE_CONFLICT: the doubt ends there. The page is read again, and says so with the reason kept (`reread`).
// - STATE_CONFLICT: the plan closed, was decided, or someone else did the same meanwhile. Nothing more is sent from
//   the page, which leads back to the plan. NOT_FOUND and FORBIDDEN take the plan off the page (T6, T7); 401 ends the
//   session.
import { randomUUID } from "node:crypto";

import { call, type PlanBody } from "../../../../../../src/api.ts";
import {
  answerOf,
  cleanReason,
  clip,
  type CommandKey,
  commandOf,
  digestOf,
  keyFor,
  type Press,
  PLAN_REASON_MAX,
  pressOf,
  unansweredAfter,
  unansweredOf,
} from "../../../../../../src/command.ts";
import { moreGoesBack, pickPlan, PLAN_ACTS, type PlanAct, type Seen, type Stop } from "../../../../../../src/plans.ts";
import { idOf } from "../../../../../../src/reading.ts";
import type { StudioRole } from "../../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";

export const actOf = (value: unknown): PlanAct | null => PLAN_ACTS.find((act) => act === value) ?? null;

/** How the last press ended, as the page says it. */
export type Ending =
  /** Recorded, with what the plan became by it: why it still takes nobody new, what goes back to its buyers, and
   * whether a payment outside that sum may go back too. */
  | {
      readonly kind: "done";
      readonly stops: readonly Stop[];
      readonly backXof: number | null;
      readonly backToo: boolean;
    }
  /** A reason is missing or too long; or the service didn't take its words. */
  | { readonly kind: "missing" }
  | { readonly kind: "textRefused" }
  /** No answer, or not in words Studio reads: it may have been recorded. */
  | { readonly kind: "unreachable" }
  /** More would go back than the page said: nothing was cancelled. */
  | { readonly kind: "more" }
  /** The plan no longer takes this act; `mine`: maybe by one of the operator's sends that got no answer. */
  | { readonly kind: "state"; readonly mine: boolean }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "forbidden"; readonly roles: readonly StudioRole[] | null; readonly reference: string };

export interface ActState {
  /** The plan and the act the key is for: a state from another page sends nothing under its key. */
  readonly planId?: string;
  readonly act?: PlanAct;
  /** The decision's key, and what it was last sent with (T54). */
  readonly command?: CommandKey;
  /** The key of a decision that got no answer, "*" for several. */
  readonly unanswered?: string;
  /** The last press: the reason it held, and how it ended. */
  readonly last?: { readonly reason: string; readonly ending: Ending };
}
export const UNSENT: ActState = {};

export type Outcome =
  | { readonly ended: true }
  /** `reread`: what the page says of the plan is no longer true. */
  | { readonly ended: false; readonly state: ActState; readonly reread?: true };

/** What the page said a cancellation gives back, as its form sent it back; null when it didn't. */
export function seenOf(form: FormData): Seen | null {
  const numbers = [form.get("buyers"), form.get("pieces"), form.get("back")].map((value) =>
    typeof value === "string" && /^\d{1,15}$/u.test(value) ? Number(value) : null,
  );
  const [buyers = null, pieces = null, backXof = null] = numbers;
  return buyers === null || pieces === null || backXof === null ? null : { buyers, pieces, backXof };
}

/** The state a form was sent from, as the browser sent it back, checked before it's used: for this act on this plan,
 * its key and what's in doubt; anything else is the state before any send. */
export function stateOf(value: unknown, planId: string, act: PlanAct): ActState {
  const start: ActState = { planId, act };
  if (typeof value !== "object" || value === null) return start;
  const from = value as Readonly<Record<string, unknown>>;
  if (idOf(from["planId"]) !== planId || from["act"] !== act) return start;
  const command = commandOf(from["command"]);
  return command === null ? start : { ...start, command, ...unansweredOf(from["unanswered"]) };
}

/** Records one act on a plan, once. */
export async function decide(
  from: ActState,
  {
    planId,
    act,
    typed,
    seen = null,
  }: {
    readonly planId: string;
    readonly act: PlanAct;
    readonly typed: string;
    /** With a cancellation: what its page said it gives back. */
    readonly seen?: Seen | null;
  },
  {
    token,
    mock,
    press = pressOf(null),
  }: { readonly token: string; readonly mock: string | undefined; readonly press?: Press },
): Promise<Outcome> {
  const end = (state: ActState, ending: Ending): Outcome => ({
    ended: false,
    ...(ending.kind === "more" ? { reread: true } : {}),
    // Kept a little longer than the contract takes, so that one too long is refused as such rather than cut.
    state: { ...state, last: { reason: clip(typed, PLAN_REASON_MAX + 100), ending } },
  });
  const reason = cleanReason(typed, PLAN_REASON_MAX);
  if (reason === null) return end(from, { kind: "missing" });
  const body = {
    decision: act,
    reason,
    ...(seen === null ? {} : { seen: { buyers: seen.buyers, pieces: seen.pieces, back_xof: seen.backXof } }),
  };
  const command = await keyFor(from.command, await digestOf({ planId, body }), press);
  const result = await call<PlanBody>("decideStudioCampaign", {
    method: "post",
    path: `/v1/studio/campaigns/${encodeURIComponent(planId)}/decisions`,
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  const receipt = result.ok ? pickPlan(result.data) : null;
  // A receipt that isn't this plan settles nothing.
  const settled = result.ok ? receipt?.id === planId : answerOf(result);
  const standing = !result.ok && result.kind === "error" && result.error.code === "PREVIEW_STALE";
  const unanswered = standing ? undefined : unansweredAfter(from.unanswered, command.key, settled, press);
  // Not expected (keyFor changes the key with what's sent), but a new key is the way out of a key conflict.
  const conflict = !result.ok && result.kind === "error" && result.error.code === "IDEMPOTENCY_MISMATCH";
  const state: ActState = {
    planId,
    act,
    command: conflict ? { key: randomUUID(), sentFor: null } : command,
    ...unansweredOf(unanswered),
  };
  if (result.ok) {
    return receipt?.id !== planId
      ? end(state, { kind: "unreachable" })
      : end(state, {
          kind: "done",
          stops: receipt.stops,
          backXof: receipt.backXof,
          backToo: moreGoesBack(receipt),
        });
  }
  if (result.kind === "unreachable") return end(state, { kind: "unreachable" });
  const { code, param, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return end(state, { kind: "forbidden", roles: await viewerRoles(), reference });
    case "NOT_FOUND":
      return end(state, { kind: "gone" });
    case "PREVIEW_STALE":
      return end(state, { kind: "more" });
    case "STATE_CONFLICT":
      return end(state, { kind: "state", mine: unanswered !== undefined });
    default:
      return end(
        state,
        code === "INVALID_REQUEST" && param === "reason" ? { kind: "textRefused" } : { kind: "refused", reference },
      );
  }
}
