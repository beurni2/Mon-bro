// S11's sending on Studio's server (spec §12, §17; FQ124; T1, T6, T38, T41, T43, T54), run by the page's server action
// (./send-actions.ts) for its form (./send-flow.tsx): the payouts leave exactly as they were previewed, all of them or
// none (sendStudioPayouts).
// - No sum and no account is sent: the preview's id stands for them. One that expired, where something moved, or that
//   isn't the operator's own sends nothing (PREVIEW_STALE, or NOT_FOUND naming it), nor does one with nothing left to
//   send (STATE_CONFLICT): the page reads the sums again (`reread`).
// - One Idempotency-Key while the preview is the same (src/command.ts keyFor): a double press, or a retry after a lost
//   answer, gets the first sending back and sends nothing more. With no answer the page says that they may have left,
//   and stays in doubt until that key is answered (`unanswered`). Under another preview nothing leaves twice either:
//   the API leaves out a payout already sent (T41).
import { randomUUID } from "node:crypto";

import { call, type PayoutSendingBody } from "../../../../src/api.ts";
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
} from "../../../../src/command.ts";
import { pickSending } from "../../../../src/payouts.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

/** How the last press ended, as the page says it. */
export type Ending =
  /** Sent, `payouts` of them, by the simulated partner or not (T44): it has yet to say that they arrived (T34). */
  | { readonly kind: "done"; readonly payouts: number; readonly simulated: boolean }
  /** The sums asked again, by the operator. */
  | { readonly kind: "renewed" }
  /** No answer, or not in words Studio reads: they may have left. */
  | { readonly kind: "noAnswer" }
  /** The preview no longer stands, for its time or for what changed: nothing left with it. */
  | { readonly kind: "moved" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "forbidden"; readonly roles: readonly StudioRole[] | null; readonly reference: string };

export interface SendState {
  /** The sending's key, and the preview it was last sent with (T54). */
  readonly command?: CommandKey;
  /** The key of a sending that got no answer, "*" for several. */
  readonly unanswered?: string;
  readonly last?: Ending;
}
export const UNSENT: SendState = {};

export type Outcome =
  { readonly ended: true } | { readonly ended: false; readonly state: SendState; readonly reread: boolean };

/** The state a form was sent from, as the browser sent it back: its key and what's in doubt, checked before they're
 * used; anything else is the state before any send. */
export function stateOf(value: unknown): SendState {
  if (typeof value !== "object" || value === null) return UNSENT;
  const from = value as Readonly<Record<string, unknown>>;
  const command = commandOf(from["command"]);
  return command === null ? UNSENT : { command, ...unansweredOf(from["unanswered"]) };
}

/** Sends the payouts of a preview, once. */
export async function send(
  from: SendState,
  previewId: string,
  {
    token,
    mock,
    press = pressOf(null),
  }: { readonly token: string; readonly mock: string | undefined; readonly press?: Press },
): Promise<Outcome> {
  const body = { preview_id: previewId };
  const command = await keyFor(from.command, await digestOf(body), press);
  const result = await call<PayoutSendingBody>("sendStudioPayouts", {
    method: "post",
    path: "/v1/studio/payout-sendings",
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  const sent = result.ok ? pickSending(result.data) : null;
  // A receipt that isn't a sending settles nothing.
  const settled = result.ok ? sent !== null : answerOf(result);
  const unanswered = unansweredAfter(from.unanswered, command.key, settled, press);
  // Not expected (keyFor changes the key with the preview), but a new key is the way out of a key conflict.
  const conflict = !result.ok && result.kind === "error" && result.error.code === "IDEMPOTENCY_MISMATCH";
  const state: SendState = {
    command: conflict ? { key: randomUUID(), sentFor: null } : command,
    ...unansweredOf(unanswered),
  };
  const end = (last: Ending, reread = false): Outcome => ({ ended: false, state: { ...state, last }, reread });
  if (result.ok) return sent === null ? end({ kind: "noAnswer" }) : end({ kind: "done", ...sent }, true);
  if (result.kind === "unreachable") return end({ kind: "noAnswer" });
  const { code, param, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return end({ kind: "forbidden", roles: await viewerRoles(), reference });
    case "PREVIEW_STALE":
    case "STATE_CONFLICT":
      return end({ kind: "moved" }, true);
    case "NOT_FOUND":
      return param === "preview_id" ? end({ kind: "moved" }, true) : end({ kind: "refused", reference });
    default:
      return end({ kind: "refused", reference });
  }
}
