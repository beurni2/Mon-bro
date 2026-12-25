// S10's three steps on Studio's server (spec §17, §19, §30; ux §20; studio §9.3; UX10; F16; T6, T7, T34, T41,
// T54), run by the page's server action (./actions.ts) for its forms (./flow.tsx).
// - « Vérifier le statut » (reconcileStudioRefund): the partner is asked about this very instruction, with the
//   operator's reason. It sends no money and carries no key: pressed twice, it asks twice at most, so nothing
//   is left in doubt.
// - « Relancer le remboursement » (relaunchStudioRefund): another refund for the same sum. One
//   Idempotency-Key while the refund, the version read and the reason are the same (src/command.ts keyFor),
//   and `If-Match` that version: a double press, or a retry after a lost answer, gets the first receipt, never
//   a second refund. With no answer the page says that it may exist, and stays in doubt until that key is
//   answered (`unanswered`).
// - « Suivi » (followStudioRefund): who follows it, and when they look again. `If-Match` and no key (the
//   contract's operation is versioned, not idempotent): sent again after a lost answer, one that was recorded
//   meets VERSION_CONFLICT, and the page then says that it may be the operator's own, and shows who follows it.
// Each reads the refund again (`reread`) once something may have changed, so what the page shows is what the
// API holds. NOT_FOUND and FORBIDDEN take the refund off the page (T6, T7); 401 ends the session.
import { randomUUID } from "node:crypto";

import { call, type RefundBody, type RefundCheckBody } from "../../../../../src/api.ts";
import {
  answerOf,
  cleanReason,
  type CommandKey,
  commandOf,
  digestOf,
  keyFor,
  type Press,
  pressOf,
  unansweredAfter,
  unansweredOf,
} from "../../../../../src/command.ts";
import type { Typed } from "../../../../../src/follow.ts";
import { idOf } from "../../../../../src/reading.ts";
import { pickAskedRefund, pickRefund, type AskedRefund } from "../../../../../src/refunds.ts";
import { followRecord, refusalOf, refusedField, type FollowEnding } from "../../follow-step.ts";

export const ACTIONS = ["check", "relaunch", "follow"] as const;
export type Action = (typeof ACTIONS)[number];
export const actionOf = (value: unknown): Action | null => ACTIONS.find((action) => action === value) ?? null;

/** How the last press ended, as the page says it. */
export type Ending =
  | ({ readonly kind: "asked" } & AskedRefund)
  | { readonly kind: "relaunched"; readonly id: string; readonly reference: string }
  /** The new refund to check before it's sent, or its reason taken up again: nothing was sent. */
  | { readonly kind: "review" }
  | { readonly kind: "edit" }
  | FollowEnding;

export interface RefundState {
  /** The refund the key is for: a state from another refund's page sends nothing under its key. */
  readonly refund?: string;
  /** The new refund's key, and what it was last sent with (T54). */
  readonly command?: CommandKey;
  /** The key of a new refund that got no answer, "*" for several. */
  readonly unanswered?: string;
  /** A follow-up got no answer: it may have been recorded. */
  readonly followDoubt?: true;
  /** The last press: which form, what it held, and how it ended. */
  readonly last?: { readonly action: Action; readonly typed: Typed; readonly ending: Ending };
}
export const UNSENT: RefundState = {};

export type Outcome =
  { readonly ended: true } | { readonly ended: false; readonly state: RefundState; readonly reread: boolean };

/** The state a form was sent from, as the browser sent it back, checked before it's used: for `refund`, its key
 * and what's in doubt; anything else is the state before any send. */
export function stateOf(value: unknown, refund: string): RefundState {
  if (typeof value !== "object" || value === null) return { refund };
  const from = value as Readonly<Record<string, unknown>>;
  if (idOf(from["refund"]) !== refund) return { refund };
  const command = commandOf(from["command"]);
  return {
    refund,
    ...(command === null ? {} : { command, ...unansweredOf(from["unanswered"]) }),
    ...(from["followDoubt"] === true ? { followDoubt: true } : {}),
  };
}

/** What one press works on: the refund, the version and the time the page read it at, and what was typed. */
export interface Pressed {
  readonly refund: string;
  readonly version: number;
  readonly readAt: string;
  readonly typed: Typed;
}
interface With {
  readonly token: string;
  readonly mock: string | undefined;
  readonly press?: Press;
}

const pathOf = (refund: string, step: string) => `/v1/studio/refunds/${encodeURIComponent(refund)}/${step}`;

/** The state with how `action` ended. */
const ended =
  (action: Action, typed: Typed) =>
  (state: RefundState, ending: Ending, reread = false): Outcome => ({
    ended: false,
    state: { ...state, last: { action, typed, ending } },
    reread,
  });

/** « Vérifier le statut »: asks the partner where the refund stands. */
export async function check(from: RefundState, pressed: Pressed, { token, mock }: With): Promise<Outcome> {
  const { refund, typed } = pressed;
  const end = ended("check", typed);
  const reason = cleanReason(typed.reason);
  if (reason === null) return end(from, { kind: "missing", fields: ["reason"] });
  const result = await call<RefundCheckBody>("reconcileStudioRefund", {
    method: "post",
    path: pathOf(refund, "reconcile"),
    body: { reason },
    token,
    mock,
  });
  if (result.ok) {
    const asked = pickAskedRefund(result.data);
    return end(from, asked === null ? { kind: "noAnswer" } : { kind: "asked", ...asked }, true);
  }
  const ending = await refusalOf(result);
  if (ending === "over") return { ended: true };
  if (ending !== null) return end(from, ending);
  return end(from, refusedField(result, { reason: "reason" }));
}

/** The new refund as it's shown for a check: its key is already this reason's, so two quick presses of the
 * page's button, before its scripts run, make one (T54). */
export async function keyed(from: RefundState, pressed: Pressed, press: Press = pressOf(null)): Promise<RefundState> {
  const body = relaunchBody(pressed.typed);
  if (body === null) return from;
  return { ...from, command: await keyFor(from.command, await digestFor(pressed, body), press) };
}

const relaunchBody = ({ reason: typed }: Typed): { readonly reason: string } | null => {
  const reason = cleanReason(typed);
  return reason === null ? null : { reason };
};
const digestFor = ({ refund, version }: Pressed, body: unknown) => digestOf({ refund, version, body });

/** « Relancer le remboursement »: makes another for the same sum, once. */
export async function relaunch(
  from: RefundState,
  pressed: Pressed,
  { token, mock, press = pressOf(null) }: With,
): Promise<Outcome> {
  const { refund, version, typed } = pressed;
  const end = ended("relaunch", typed);
  const body = relaunchBody(typed);
  if (body === null) return end(from, { kind: "missing", fields: ["reason"] });
  const command = await keyFor(from.command, await digestFor(pressed, body), press);
  const result = await call<RefundBody>("relaunchStudioRefund", {
    method: "post",
    path: pathOf(refund, "relaunches"),
    body,
    token,
    idempotencyKey: command.key,
    ifMatch: version,
    mock,
  });
  const made = result.ok ? pickRefund(result.data) : null;
  // A receipt that isn't another refund in this one's place settles nothing.
  const settled = result.ok ? made !== null && made.replaces === refund : answerOf(result);
  // Made: a refund is replaced once (its version was read by every earlier send), so none of them made another.
  const unanswered =
    settled === true && made !== null ? undefined : unansweredAfter(from.unanswered, command.key, settled, press);
  // Not expected (keyFor changes the key with what's sent), but a new key is the way out of a key conflict.
  const conflict = !result.ok && result.kind === "error" && result.error.code === "IDEMPOTENCY_MISMATCH";
  const state: RefundState = {
    refund,
    command: conflict ? { key: randomUUID(), sentFor: null } : command,
    ...unansweredOf(unanswered),
    ...(from.followDoubt === true ? { followDoubt: true } : {}),
  };
  if (result.ok) {
    return made === null || settled !== true
      ? end(state, { kind: "noAnswer" })
      : end(state, { kind: "relaunched", id: made.id, reference: made.reference }, true);
  }
  const ending = await refusalOf(result);
  if (ending === "over") return { ended: true };
  if (ending !== null) return end(state, ending, ending.kind === "changed" || ending.kind === "state");
  return end(state, refusedField(result, { reason: "reason" }));
}

/** « Suivi »: the operator follows the refund, and says when to look again. */
export async function follow(from: RefundState, pressed: Pressed, auth: With): Promise<Outcome> {
  const { followDoubt, ...settled } = from;
  const followed = await followRecord(
    "followStudioRefund",
    pathOf(pressed.refund, "follow-ups"),
    pressed,
    auth,
    followDoubt === true,
  );
  if (followed.ended) return followed;
  const state: RefundState = { ...settled, ...(followed.doubt ? { followDoubt: true } : {}) };
  return ended("follow", pressed.typed)(state, followed.ending, followed.reread);
}
