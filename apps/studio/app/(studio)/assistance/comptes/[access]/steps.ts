// S04 / Récupération ou suppression on Studio's server (spec §32; T6, T13, T54): revoke an opened
// account's sessions, or record a recovery or a deletion request on it, with the reason, through the
// operator's own access. The server action (./actions.ts) runs them for the page's forms
// (./request-flow.tsx).
// - Each action carries its own Idempotency-Key, kept while its body is the same (src/command.ts
//   keyFor): a double press or a retry after a lost answer gets the first receipt, never a second
//   action. An attempt that got no answer stays in doubt until its own key answers (`unansweredAfter`),
//   and the page says it may have been done.
// - The API's answer is "Demande traitée", its fields picked (src/support.ts
//   pickAction). STATE_CONFLICT (the request already recorded, or the access ended) and NOT_FOUND
//   (not the operator's access) read the account again; FORBIDDEN shows the refused state without
//   signing out; 401 ends the session. The reason stays typed on every failure.
import { randomUUID } from "node:crypto";

import { call, type AccountActionBody } from "../../../../../src/api.ts";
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
} from "../../../../../src/command.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { ACTION_KINDS, pickAction, type ActionKind, type DoneAction } from "../../../../../src/support.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";

export type RequestProblem =
  /** No answer: the action may have been done. */
  | { readonly kind: "unknown" }
  | { readonly kind: "refused"; readonly reference: string }
  /** STATE_CONFLICT: already recorded, or the access ended. */
  | { readonly kind: "conflict" }
  /** NOT_FOUND: not an access of the operator's. */
  | { readonly kind: "gone" };

export interface FormState {
  readonly view: "form";
  /** Each action's key and the body it was last sent with (T54); none before the first send. */
  readonly commands: Readonly<Partial<Record<ActionKind, CommandKey>>>;
  /** Each action's attempt that got no answer, by its key ("*" for several). */
  readonly unanswered: Readonly<Partial<Record<ActionKind, string>>>;
  /** The action last sent, and the reason typed for it: its form stays open with its words, also when
   * the page was answered before its scripts ran. */
  readonly last?: { readonly kind: ActionKind; readonly reason: string };
  /** The last send lacked the reason. */
  readonly missing?: true;
  readonly problem?: RequestProblem;
}

export type RequestState =
  | FormState
  | { readonly view: "done"; readonly action: DoneAction }
  | {
      readonly view: "refused";
      readonly roles: readonly StudioRole[] | null;
      readonly reference: string;
      /** An earlier send of this page's is still in doubt. */
      readonly uncertain?: true;
    };

/** A step's result: the next state, or the session's end; and whether to read the account again. */
export type RequestOutcome =
  { readonly ended: true } | { readonly ended: false; readonly state: RequestState; readonly reread: boolean };

const KEPT_REASON = REASON_MAX + 100;
const ID = /^[A-Za-z0-9_-]{1,64}$/u;

/** An access's id as the contract writes them ("acs_ben_1"), or null. */
export function accessIdOf(value: unknown): string | null {
  return typeof value === "string" && ID.test(value) ? value : null;
}

/** An action as the page's buttons send it, or null. */
export function actionOf(value: unknown): ActionKind | null {
  return ACTION_KINDS.find((kind) => kind === value) ?? null;
}

const fresh = (): CommandKey => ({ key: randomUUID(), sentFor: null });

/** The form before its first send: no key yet, so a page the browser shows again (Back) never sends
 * a key it already used; `requestStateOf` makes them at the first send, on Studio's server. */
export const UNSENT: FormState = { view: "form", commands: {}, unanswered: {} };
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

/**
 * The form's state as the browser sent it back (`useActionState` keeps it in the page), checked
 * before it's used: each action's key and its doubt; a key that's missing or malformed is a new one.
 * The page starts with none, so its first send makes them.
 */
export function requestStateOf(
  value: unknown,
): FormState & { readonly commands: Readonly<Record<ActionKind, CommandKey>> } {
  const record = isRecord(value) && value["view"] === "form" ? value : {};
  const commands = isRecord(record["commands"]) ? record["commands"] : {};
  const unanswered = isRecord(record["unanswered"]) ? record["unanswered"] : {};
  const keys = Object.fromEntries(ACTION_KINDS.map((kind) => [kind, commandOf(commands[kind]) ?? fresh()]));
  const doubts = Object.fromEntries(
    ACTION_KINDS.flatMap((kind) => {
      const doubt = unansweredOf(unanswered[kind]).unanswered;
      return doubt === undefined ? [] : [[kind, doubt]];
    }),
  );
  return {
    view: "form",
    commands: keys as Record<ActionKind, CommandKey>,
    unanswered: doubts,
  };
}

const ROUTES: Readonly<
  Record<
    ActionKind,
    {
      readonly operation: "revokeStudioAccountSessions" | "recordStudioAccountRequest";
      readonly segment: string;
      readonly body: (reason: string) => Readonly<Record<string, string>>;
    }
  >
> = {
  revoke_sessions: {
    operation: "revokeStudioAccountSessions",
    segment: "session-revocations",
    body: (reason) => ({ reason }),
  },
  record_recovery: {
    operation: "recordStudioAccountRequest",
    segment: "account-requests",
    body: (reason) => ({ kind: "recovery", reason }),
  },
  record_deletion: {
    operation: "recordStudioAccountRequest",
    segment: "account-requests",
    body: (reason) => ({ kind: "deletion", reason }),
  },
};

/** Does one action on the opened account, with the reason typed. */
export async function act(
  from: FormState,
  kind: ActionKind,
  accessId: string,
  typed: string,
  token: string,
  mock: string | undefined,
): Promise<RequestOutcome> {
  const last = { kind, reason: clip(typed, KEPT_REASON) };
  const kept: FormState = { view: "form", commands: from.commands, unanswered: from.unanswered, last };
  const reason = cleanReason(last.reason);
  if (reason === null) return { ended: false, state: { ...kept, missing: true }, reread: false };
  const route = ROUTES[kind];
  const body = route.body(reason);
  const command = keyFor(from.commands[kind] ?? fresh(), await digestOf(body), randomUUID);
  const result = await call<AccountActionBody>(route.operation, {
    method: "post",
    path: `/v1/studio/account-accesses/${encodeURIComponent(accessId)}/${route.segment}`,
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  const answered = result.ok ? pickAction(result.data) !== null : answerOf(result);
  const doubt = unansweredAfter(from.unanswered[kind], command.key, answered);
  const others = Object.fromEntries(Object.entries(from.unanswered).filter(([other]) => other !== kind));
  const unanswered = doubt === undefined ? others : { ...others, [kind]: doubt };
  const form = (problem: RequestProblem, reread = false, key: CommandKey = command): RequestOutcome => ({
    ended: false,
    state: { view: "form", commands: { ...from.commands, [kind]: key }, unanswered, last, problem },
    reread,
  });
  if (result.ok) {
    const action = pickAction(result.data);
    return action === null
      ? form({ kind: "unknown" })
      : { ended: false, state: { view: "done", action }, reread: false };
  }
  if (result.kind === "unreachable") return form({ kind: "unknown" });
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return {
        ended: false,
        state: {
          view: "refused",
          roles: await viewerRoles(),
          reference: result.error.request_id,
          ...(Object.keys(unanswered).length === 0 ? {} : { uncertain: true as const }),
        },
        reread: false,
      };
    case "STATE_CONFLICT":
      return form({ kind: "conflict" }, true);
    case "NOT_FOUND":
      return form({ kind: "gone" }, true);
    case "INVALID_REQUEST":
      if (result.error.param === "reason") {
        return { ended: false, state: { ...kept, unanswered, missing: true }, reread: false };
      }
      return form({ kind: "refused", reference: result.error.request_id });
    case "IDEMPOTENCY_MISMATCH":
      return form({ kind: "refused", reference: result.error.request_id }, false, fresh());
    default:
      return form({ kind: "refused", reference: result.error.request_id });
  }
}
