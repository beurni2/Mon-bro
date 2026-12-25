// Correcting Mon Bro's accounts, on Studio's server (S12, S07; spec §16, §17; FQ127; T6, T7, T34, T43, T54), run by the
// pages' server action (./actions.ts) for their form (./flow.tsx):
// - « Proposer la correction » (proposeStudioDifferenceCorrection, proposeStudioCaseCorrection): what happened, among
//   what the server offers, and why. Nothing moves before somebody else approves it;
// - « Approuver » or « Refuser » it (decideStudioCorrection), at the correction's own version;
// - « Rendre cet argent » (giveBackStudioDifference): what no order holds goes back to whoever paid it.
// Each goes under one Idempotency-Key while the record, its version and the words are the same (src/command.ts keyFor),
// and `If-Match` that version: a double press, or a retry after a lost answer, gets the first receipt and never makes a
// second. With no answer the page says that it may be recorded, and stays in doubt until that key is answered
// (`unanswered`). No sum is ever sent (T43). The record is read again (`reread`) once it may have changed; NOT_FOUND and
// FORBIDDEN take it off the page (T6, T7); 401 ends the session.
import { randomUUID } from "node:crypto";

import { call } from "../../../../src/api.ts";
import { pickCase } from "../../../../src/cases.ts";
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
} from "../../../../src/command.ts";
import { proposalBody, type Decision, type Missing, type Typed } from "../../../../src/correcting.ts";
import { pickDecided, proposedIn, type Corrected } from "../../../../src/corrections.ts";
import { pickDifference, type Linked } from "../../../../src/differences.ts";
import type { StudioOperation, StudioRole } from "../../../../src/roles.ts";
import { refusalOf } from "../follow-step.ts";

export const ACTS = ["propose", "decide", "giveBack"] as const;
export type Act = (typeof ACTS)[number];
export const actOf = (value: unknown): Act | null => ACTS.find((act) => act === value) ?? null;

/** How the last press ended, as the page says it. */
export type Ending =
  | { readonly kind: "done"; readonly what: "proposed" | "approved" | "refused" | "withdrawn" }
  /** Its refund, once the answer names it. */
  | { readonly kind: "done"; readonly what: "givenBack"; readonly refund: Linked | null }
  /** Nothing typed there, or, when `refused`, words the API didn't take. */
  | { readonly kind: "missing"; readonly fields: readonly Missing[]; readonly refused?: true }
  /** No answer, or not in words Studio reads: it may be recorded. */
  | { readonly kind: "noAnswer" }
  /** The record, or the correction, changed since the page read it (VERSION_CONFLICT) or no longer takes this
   * (STATE_CONFLICT); `mine`, maybe by an earlier send of the operator's that got no answer. */
  | { readonly kind: "changed"; readonly mine?: true }
  /** What the correction would do isn't what was shown any more (PREVIEW_STALE). */
  | { readonly kind: "stale" }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string }
  | {
      readonly kind: "forbidden";
      readonly operation: StudioOperation;
      readonly roles: readonly StudioRole[] | null;
      readonly reference: string;
    };

/** What one press is: for a record, what's asked and at which version. */
export interface Pressed {
  readonly about: Corrected;
  readonly recordId: string;
  readonly act: Act;
  /** The record's version; the correction's, to decide it. */
  readonly version: number;
  /** To decide: the correction, and which button was pressed. */
  readonly correctionId: string | null;
  readonly decision: Decision | null;
  readonly typed: Typed;
}

export interface CorrectState {
  /** The record the key is for: a state from another's page sends nothing under its key. */
  readonly record?: string;
  readonly command?: CommandKey;
  /** The key of a send that got no answer, "*" for several. */
  readonly unanswered?: string;
  /** The last press, and how it ended. */
  readonly last?: {
    readonly act: Act;
    readonly correctionId: string | null;
    readonly decision: Decision | null;
    readonly typed: Typed;
    readonly ending: Ending;
  };
}
export const UNSENT: CorrectState = {};

export type Outcome =
  { readonly ended: true } | { readonly ended: false; readonly state: CorrectState; readonly reread: boolean };

export const recordOf = (about: Corrected, id: string): string => `${about}:${id}`;

/** The state a form was sent from, as the browser sent it back, checked before it's used: for `record`, its key and
 * what's in doubt; anything else is the state before any send. */
export function stateOf(value: unknown, record: string): CorrectState {
  if (typeof value !== "object" || value === null) return { record };
  const from = value as Readonly<Record<string, unknown>>;
  if (from["record"] !== record) return { record };
  const command = commandOf(from["command"]);
  return command === null ? { record } : { record, command, ...unansweredOf(from["unanswered"]) };
}

interface Send {
  readonly operation: StudioOperation;
  readonly path: string;
  readonly body: object;
  /** What the receipt says was done; null when it isn't this send's. */
  readonly done: (data: unknown) => Extract<Ending, { readonly kind: "done" }> | null;
}

const PATHS = { difference: "/v1/studio/differences", case: "/v1/studio/support-cases" } as const;

/** The command a press sends, or the fields it lacks; null for a press Studio wouldn't make. */
function commandFor({
  about,
  recordId,
  act,
  correctionId,
  decision,
  typed,
}: Pressed): Send | readonly Missing[] | null {
  const path = `${PATHS[about]}/${encodeURIComponent(recordId)}`;
  if (act === "propose") {
    const proposal = proposalBody(about, typed);
    if (!proposal.ok) return proposal.missing;
    // The receipt is the record, with this proposal waiting in it.
    const proposed = (data: unknown): boolean => {
      const answered = about === "case" ? pickCase(data) : pickDifference(data);
      const correcting =
        answered === null ? null : "money" in answered ? (answered.money?.correcting ?? null) : answered;
      return answered?.id === recordId && correcting !== null && proposedIn(correcting)?.kind === proposal.body.kind;
    };
    return {
      operation: about === "case" ? "proposeStudioCaseCorrection" : "proposeStudioDifferenceCorrection",
      path: `${path}/corrections`,
      body: proposal.body,
      done: (data) => (proposed(data) ? { kind: "done", what: "proposed" } : null),
    };
  }
  const reason = cleanReason(typed.reason);
  if (act === "giveBack") {
    if (about !== "difference") return null;
    if (reason === null) return ["reason"];
    return {
      operation: "giveBackStudioDifference",
      path: `${path}/returns`,
      body: { reason },
      done: (data) => {
        const difference = pickDifference(data);
        return difference?.id === recordId && difference.settledBy === "given_back"
          ? { kind: "done", what: "givenBack", refund: difference.refund }
          : null;
      },
    };
  }
  if (correctionId === null || decision === null) return null;
  if (reason === null) return ["reason"];
  const ends: readonly ("approved" | "refused" | "withdrawn")[] =
    decision === "approve" ? ["approved"] : ["refused", "withdrawn"];
  return {
    operation: "decideStudioCorrection",
    path: `/v1/studio/corrections/${encodeURIComponent(correctionId)}/decision`,
    body: { decision, note: reason },
    done: (data) => {
      const decided = pickDecided(data);
      const what = decided?.id === correctionId ? ends.find((state) => state === decided.state) : undefined;
      return what === undefined ? null : { kind: "done", what };
    },
  };
}

/** The contract's fields, as the form names them. */
const FIELDS: Readonly<Record<string, Missing>> = {
  kind: "kind",
  reason: "reason",
  note: "reason",
  shop_message: "shopMessage",
};

/** Sends what was pressed, once. */
export async function correct(
  from: CorrectState,
  pressed: Pressed,
  { token, mock, press = pressOf(null) }: { token: string; mock: string | undefined; press?: Press },
): Promise<Outcome> {
  const { about, recordId, act, version, correctionId, decision, typed } = pressed;
  const record = recordOf(about, recordId);
  const end = (state: CorrectState, ending: Ending, reread = false): Outcome => ({
    ended: false,
    state: { ...state, last: { act, correctionId, decision, typed, ending } },
    reread,
  });
  const send = commandFor(pressed);
  // A press Studio wouldn't make does nothing: the page keeps what it shows.
  if (send === null) return { ended: false, state: from, reread: false };
  if (!("operation" in send)) return end(from, { kind: "missing", fields: send });
  const { operation, path, body } = send;
  const command = await keyFor(from.command, await digestOf({ record, act, path, version, body }), press);
  const result = await call<unknown>(operation, {
    method: "post",
    path,
    body,
    token,
    idempotencyKey: command.key,
    ifMatch: version,
    mock,
  });
  const done = result.ok ? send.done(result.data) : null;
  // A receipt that isn't this send's settles nothing. Done, every earlier send was at this version or an older one, so
  // none of them did anything.
  const settled = result.ok ? done !== null : answerOf(result);
  const unanswered = done === null ? unansweredAfter(from.unanswered, command.key, settled, press) : undefined;
  // Not expected (keyFor changes the key with what's sent), but a new key is the way out of a key conflict.
  const conflict = !result.ok && result.kind === "error" && result.error.code === "IDEMPOTENCY_MISMATCH";
  const known: CorrectState = { record, command: conflict ? { key: randomUUID(), sentFor: null } : command };
  const state: CorrectState = { ...known, ...unansweredOf(unanswered) };
  if (result.ok) return done === null ? end(state, { kind: "noAnswer" }) : end(state, done, true);
  if (result.kind === "error" && result.error.code === "PREVIEW_STALE") {
    return end(known, unanswered === undefined ? { kind: "stale" } : { kind: "changed", mine: true }, true);
  }
  const refusal = await refusalOf(result);
  if (refusal === "over") return { ended: true };
  if (refusal === null) {
    const field = result.kind === "error" ? FIELDS[result.error.param ?? ""] : undefined;
    return field === undefined
      ? end(state, { kind: "refused", reference: result.kind === "error" ? result.error.request_id : "" })
      : end(state, { kind: "missing", fields: [field], refused: true });
  }
  switch (refusal.kind) {
    // Read again, the record says whether an earlier send in doubt was recorded: nothing is left in doubt.
    case "changed":
    case "state":
      return end(known, { kind: "changed", ...(unanswered === undefined ? {} : { mine: true }) }, true);
    case "forbidden":
      return end(state, { ...refusal, operation });
    default:
      return end(state, refusal);
  }
}
