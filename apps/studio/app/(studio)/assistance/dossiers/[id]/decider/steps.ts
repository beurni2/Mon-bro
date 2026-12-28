// S07's decision on Studio's server (spec §17; FQ71, FQ128; ADR-077; T6, T7, T32, T43, T54), run by the page's server
// action (./actions.ts) for its form (./flow.tsx): « Remis comme convenu » or « Pas fourni comme convenu », as
// previewed (decideStudioCase), or, for a buyer who contests the first, that decision kept and answered
// (resolveStudioSupportCase, answer_appeal).
// - No sum is sent: the preview's id stands for them. One that expired, whose sums moved, or that isn't the
//   operator's own decides nothing (PREVIEW_STALE, or NOT_FOUND naming it), and the page asks for another.
// - One Idempotency-Key while the preview, the version read and the words are the same (src/command.ts keyFor),
//   and `If-Match` that version: a double press, or a retry after a lost answer, gets the first receipt, never a
//   second decision. With no answer the page says that it may be made, and stays in doubt until that key is
//   answered (`unanswered`).
// - The case and its preview are read again (`reread`) once either may have changed. NOT_FOUND and FORBIDDEN take
//   the case off the page (T6, T7); 401 ends the session.
import { randomUUID } from "node:crypto";

import { call, type SupportCaseBody } from "../../../../../../src/api.ts";
import { decisionBody, type Choice, type Missing, type Typed } from "../../../../../../src/case-decision.ts";
import { pickCase } from "../../../../../../src/cases.ts";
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
} from "../../../../../../src/command.ts";
import { idOf } from "../../../../../../src/reading.ts";
import type { StudioOperation, StudioRole } from "../../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";

/** How the last press ended, as the page says it. */
export type Ending =
  /** Decided; `waits` when it applies only once the partner has answered about the shop's payout. */
  | { readonly kind: "done"; readonly choice: Choice; readonly waits: boolean }
  | { readonly kind: "missing"; readonly fields: readonly Missing[] }
  /** The decision to check before it's sent, from the case at `version`, or its words taken up again: nothing was
   * sent. */
  | { readonly kind: "review"; readonly version: number }
  | { readonly kind: "edit" }
  /** The sums asked again, by the operator, from the case at `version`. */
  | { readonly kind: "renewed"; readonly version: number | null }
  /** No answer, or not in words Studio reads: it may have been decided. */
  | { readonly kind: "noAnswer" }
  /** The preview no longer stands (PREVIEW_STALE): nothing was decided. `version` is the case's, as it was read. */
  | { readonly kind: "stale"; readonly version: number; readonly mine?: true }
  /** The case changed since the page read it (VERSION_CONFLICT), or no longer takes this (STATE_CONFLICT). For these
   * and a preview that no longer stands, `mine`: maybe by a decision of the operator's that got no answer. */
  | { readonly kind: "changed"; readonly mine?: true }
  | { readonly kind: "state"; readonly mine?: true }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string }
  | {
      readonly kind: "forbidden";
      readonly operation: StudioOperation;
      readonly roles: readonly StudioRole[] | null;
      readonly reference: string;
    };

export interface DecideState {
  /** The case the key is for: a state from another case's page sends nothing under its key. */
  readonly caseId?: string;
  /** The decision's key, and what it was last sent with (T54). */
  readonly command?: CommandKey;
  /** The key of a decision that got no answer, "*" for several. */
  readonly unanswered?: string;
  /** The last press: what the form held, and how it ended. */
  readonly last?: { readonly typed: Typed; readonly ending: Ending };
}
export const UNSENT: DecideState = {};

export type Outcome =
  { readonly ended: true } | { readonly ended: false; readonly state: DecideState; readonly reread: boolean };

/** The state a form was sent from, as the browser sent it back, checked before it's used: for `caseId`, its key and
 * what's in doubt; anything else is the state before any send. */
export function stateOf(value: unknown, caseId: string): DecideState {
  if (typeof value !== "object" || value === null) return { caseId };
  const from = value as Readonly<Record<string, unknown>>;
  if (idOf(from["caseId"]) !== caseId) return { caseId };
  const command = commandOf(from["command"]);
  return command === null ? { caseId } : { caseId, command, ...unansweredOf(from["unanswered"]) };
}

/** What one press works on: the case at the version the page read, its preview, and what was typed. */
export interface Pressed {
  readonly caseId: string;
  readonly version: number;
  readonly previewId: string;
  /** The product was handed over, as the page read it. */
  readonly handedOver: boolean;
  readonly typed: Typed;
}

const ROUTES = { decideStudioCase: "decision", resolveStudioSupportCase: "resolution" } as const;

/** The contract's fields, as the form names them. */
const FIELDS: Readonly<Record<string, Missing>> = {
  decision: "choice",
  product: "product",
  message: "message",
  shop_message: "shopMessage",
  reason: "reason",
};

/** Makes the decision, once. */
export async function decide(
  from: DecideState,
  { caseId, version, previewId, handedOver, typed }: Pressed,
  { token, mock, press = pressOf(null) }: { token: string; mock: string | undefined; press?: Press },
): Promise<Outcome> {
  const end = (state: DecideState, ending: Ending, reread = false): Outcome => ({
    ended: false,
    state: { ...state, last: { typed, ending } },
    reread,
  });
  const built = decisionBody(typed, previewId, handedOver);
  if (!built.ok) return end(from, { kind: "missing", fields: built.missing });
  const { operation, body } = built.value;
  const command = await keyFor(from.command, await digestOf({ caseId, version, body }), press);
  const result = await call<SupportCaseBody>(operation, {
    method: "post",
    path: `/v1/studio/support-cases/${encodeURIComponent(caseId)}/${ROUTES[operation]}`,
    body,
    token,
    idempotencyKey: command.key,
    ifMatch: version,
    mock,
  });
  const decided = result.ok ? pickCase(result.data) : null;
  // A receipt that isn't this case settles nothing.
  const settled = result.ok ? decided?.id === caseId : answerOf(result);
  // Decided: every earlier send was at this version or an older one, so none of them decided anything.
  const unanswered =
    settled === true && result.ok ? undefined : unansweredAfter(from.unanswered, command.key, settled, press);
  // Not expected (keyFor changes the key with what's sent), but a new key is the way out of a key conflict.
  const conflict = !result.ok && result.kind === "error" && result.error.code === "IDEMPOTENCY_MISMATCH";
  const known: DecideState = { caseId, command: conflict ? { key: randomUUID(), sentFor: null } : command };
  const state: DecideState = { ...known, ...unansweredOf(unanswered) };
  if (result.ok) {
    return decided?.id !== caseId || typed.choice === null
      ? end(state, { kind: "noAnswer" })
      : end(state, { kind: "done", choice: typed.choice, waits: decided.money?.decisionWaits === true }, true);
  }
  if (result.kind === "unreachable") return end(state, { kind: "noAnswer" });
  const { code, param, request_id: reference } = result.error;
  // Another send of the operator's still in doubt may be what changed the case. Read again, the case settles it: it
  // shows the decision, or, still open at a newer version, that none was made.
  const mine = unanswered === undefined ? {} : ({ mine: true } as const);
  const stale: Ending = { kind: "stale", version, ...mine };
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return end(state, { kind: "forbidden", operation, roles: await viewerRoles(), reference });
    case "PREVIEW_STALE":
      return end(known, stale, true);
    case "NOT_FOUND":
      return param === "preview_id" ? end(known, stale, true) : end(state, { kind: "gone" });
    case "VERSION_CONFLICT":
      return end(known, { kind: "changed", ...mine }, true);
    case "STATE_CONFLICT":
      return end(known, { kind: "state", ...mine }, true);
    default: {
      const named = code === "INVALID_REQUEST" ? FIELDS[param ?? ""] : undefined;
      // Words the form doesn't ask for aren't missing from it.
      const field = named === "message" && typed.message === null ? undefined : named;
      // The product was handed over since the page read the case: read again, it asks what became of it.
      return field === undefined
        ? end(state, { kind: "refused", reference })
        : end(state, { kind: "missing", fields: [field] }, field === "product");
    }
  }
}
