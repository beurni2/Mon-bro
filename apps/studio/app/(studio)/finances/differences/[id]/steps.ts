// S12's steps on a difference, on Studio's server (spec §16, §17, §19; ux §20; studio §9; F13; T6, T7, T34, T41, T54), run
// by the page's server action (./actions.ts) for its forms (./flow.tsx).
// - « Vérifier le statut » (reconcileStudioDifference): the partner is asked about that very movement, with the
//   operator's reason. It moves no money, and our accounts change by what its answer proves alone (T34). It carries no
//   key: pressed twice, it asks twice at most, so nothing is left in doubt.
// - « Suivi » (followStudioDifference; ../../follow-step.ts): who follows it, and when they look again.
// Each reads the difference again (`reread`) once something may have changed, so what the page shows is what the API
// holds. NOT_FOUND and FORBIDDEN take the difference off the page (T6, T7); 401 ends the session.
import { call, type DifferenceCheckBody } from "../../../../../src/api.ts";
import { cleanReason, type Press } from "../../../../../src/command.ts";
import { pickAskedDifference, type AskedDifference } from "../../../../../src/differences.ts";
import type { Typed } from "../../../../../src/follow.ts";
import { idOf } from "../../../../../src/reading.ts";
import { followRecord, refusalOf, refusedField, type FollowEnding } from "../../follow-step.ts";

export const ACTIONS = ["check", "follow"] as const;
export type Action = (typeof ACTIONS)[number];
export const actionOf = (value: unknown): Action | null => ACTIONS.find((action) => action === value) ?? null;

/** How the last press ended, as the page says it. */
export type Ending = ({ readonly kind: "asked" } & AskedDifference) | FollowEnding;

export interface DifferenceState {
  /** The difference the state is for: another's says nothing of this one. */
  readonly difference?: string;
  /** A follow-up got no answer: it may have been recorded. */
  readonly followDoubt?: true;
  /** The last press: which form, what it held, and how it ended. */
  readonly last?: { readonly action: Action; readonly typed: Typed; readonly ending: Ending };
}
export const UNSENT: DifferenceState = {};

export type Outcome =
  { readonly ended: true } | { readonly ended: false; readonly state: DifferenceState; readonly reread: boolean };

/** The state a form was sent from, as the browser sent it back, checked before it's used. */
export function stateOf(value: unknown, difference: string): DifferenceState {
  const from = typeof value === "object" && value !== null ? (value as Readonly<Record<string, unknown>>) : {};
  return idOf(from["difference"]) === difference && from["followDoubt"] === true
    ? { difference, followDoubt: true }
    : { difference };
}

/** What one press works on: the difference, the version and the time the page read it at, and what was typed. */
export interface Pressed {
  readonly difference: string;
  readonly version: number;
  readonly readAt: string;
  readonly typed: Typed;
}
interface With {
  readonly token: string;
  readonly mock: string | undefined;
  readonly press?: Press;
}

const pathOf = (difference: string, step: string) => `/v1/studio/differences/${encodeURIComponent(difference)}/${step}`;

/** The state with how `action` ended. */
const ended =
  (action: Action, typed: Typed) =>
  (state: DifferenceState, ending: Ending, reread = false): Outcome => ({
    ended: false,
    state: { ...state, last: { action, typed, ending } },
    reread,
  });

/** « Vérifier le statut »: asks the partner about that movement. */
export async function check(from: DifferenceState, pressed: Pressed, { token, mock }: With): Promise<Outcome> {
  const { difference, typed } = pressed;
  const end = ended("check", typed);
  const reason = cleanReason(typed.reason);
  if (reason === null) return end(from, { kind: "missing", fields: ["reason"] });
  const result = await call<DifferenceCheckBody>("reconcileStudioDifference", {
    method: "post",
    path: pathOf(difference, "reconcile"),
    body: { reason },
    token,
    mock,
  });
  if (result.ok) {
    const asked = pickAskedDifference(result.data);
    return end(from, asked === null ? { kind: "noAnswer" } : { kind: "asked", ...asked }, true);
  }
  const ending = await refusalOf(result);
  if (ending === "over") return { ended: true };
  return end(from, ending ?? refusedField(result, { reason: "reason" }));
}

/** « Suivi »: the operator follows the difference, and says when to look again. */
export async function follow(from: DifferenceState, pressed: Pressed, auth: With): Promise<Outcome> {
  const { difference, typed } = pressed;
  const followed = await followRecord(
    "followStudioDifference",
    pathOf(difference, "follow-ups"),
    pressed,
    auth,
    from.followDoubt === true,
  );
  if (followed.ended) return followed;
  const state: DifferenceState = { difference, ...(followed.doubt ? { followDoubt: true } : {}) };
  return ended("follow", typed)(state, followed.ending, followed.reread);
}
