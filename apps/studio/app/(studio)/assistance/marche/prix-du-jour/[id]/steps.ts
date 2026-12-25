// The result of a price's check on Studio's server (S05 / Contrôle de prix; spec §35; FQ120, FQ121; T6, T54,
// T72), run by the page's server action (./actions.ts) for its form (./flow.tsx): what was found at the
// counter, with a note for Studio alone.
// - One command, `recordStudioPriceCheck`, with an Idempotency-Key kept while the price and the body are
//   the same (src/command.ts keyFor): a double press or a retry after a lost answer gets the first
//   receipt, never a second result. The API takes the price down in the same command when it wasn't
//   honoured and it's still the shop's; it alone knows, so the page never says so before its answer. A
//   result is recorded once: another answers STATE_CONFLICT.
// - An attempt that got no answer may have been recorded: the page says so, and a retry with nothing
//   changed sends the same key, whose answer settles it. Until then it stays in doubt (`unanswered`,
//   src/command.ts unansweredAfter).
// - Done and STATE_CONFLICT read the price again (`reread`), so the page shows the result the API holds;
//   what was typed is kept on every failure. NOT_FOUND and FORBIDDEN end the step, without signing out;
//   401 ends the session, which only the caller can act on.
import { randomUUID } from "node:crypto";

import { call } from "../../../../../../src/api.ts";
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
} from "../../../../../../src/command.ts";
import { checkIdOf, outcomeOf, resultBody, type Missing, type Typed } from "../../../../../../src/price-checks.ts";
import type { StudioRole } from "../../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";

/** How the last send ended, as the page says it. */
export type Ending =
  | { readonly kind: "done" }
  | { readonly kind: "missing"; readonly fields: readonly Missing[] }
  /** The result to check before it's sent, or its words taken up again: nothing was sent. */
  | { readonly kind: "review" }
  | { readonly kind: "edit" }
  /** No answer: the result may have been recorded. */
  | { readonly kind: "unknown" }
  /** STATE_CONFLICT: a result was recorded meanwhile; `uncertain` when an attempt of this page's got no
   * answer, so it may be the operator's own. */
  | { readonly kind: "conflict"; readonly uncertain: boolean }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "forbidden"; readonly roles: readonly StudioRole[] | null; readonly reference: string };

export interface CheckState {
  /** The price the key is for: a state from another price's page sends nothing under its key. */
  readonly check?: string;
  /** The key and the body it was last sent with (T54); none before the first send. */
  readonly command?: CommandKey;
  /** The key of an attempt that got no answer, "*" for several. */
  readonly unanswered?: string;
  /** The last send: what was typed, and how it ended. */
  readonly last?: { readonly typed: Typed; readonly ending: Ending };
}

/** A send's result: the next state, or the session's end; and whether to read the price again. */
export type Outcome =
  { readonly ended: true } | { readonly ended: false; readonly state: CheckState; readonly reread: boolean };

/** The page's state before its first send: no key yet. The first send makes it, on Studio's server, or the
 * result shown for a check before the page's scripts run (`keyed`). */
export const UNSENT: CheckState = {};

/** A note as kept between sends: a little more than the contract takes, so one too long is refused as
 * such rather than cut. */
const KEPT_NOTE = REASON_MAX + 100;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** What the form sent. */
export const typedOf = (fields: { readonly outcome: unknown; readonly note: unknown }): Typed => ({
  outcome: outcomeOf(fields.outcome),
  note: typeof fields.note === "string" ? clip(fields.note, KEPT_NOTE) : "",
});

/** The state the form was sent from, as the browser sent it back, checked before it's used: the price,
 * its key and the attempt in doubt; anything else, or anything malformed, is the state before any send.
 * What was typed comes from the form, never from here. */
export function stateOf(value: unknown): CheckState {
  if (!isRecord(value)) return UNSENT;
  const check = checkIdOf(value["check"]);
  const command = commandOf(value["command"]);
  if (check === null || command === null) return UNSENT;
  return { check, command, ...unansweredOf(value["unanswered"]) };
}

const next = (state: CheckState, reread = false): Outcome => ({ ended: false, state, reread });

/** What a state holds for `check`: another price's page keeps nothing, since its key is that price's. */
function keptFor(previous: CheckState, check: string): CheckState {
  const { command, unanswered } = previous.check === check ? previous : UNSENT;
  return {
    check,
    ...(command === undefined ? {} : { command }),
    ...(unanswered === undefined ? {} : { unanswered }),
  };
}

/** The state Studio's server shows a result for a check in, before the page's scripts run: its key is
 * already this result's, so two quick presses of the page's button send one result (T54), and a page the
 * browser shows again (Back), with another result, takes another key. */
export async function keyed(
  previous: CheckState,
  check: string,
  typed: Typed,
  press: Press = pressOf(null),
): Promise<CheckState> {
  const kept = keptFor(previous, check);
  const checked = resultBody(typed);
  if ("missing" in checked) return kept;
  return { ...kept, command: await keyFor(kept.command, await digestOf({ check, body: checked.body }), press) };
}

/** Sends the result of `check` from what the form held. */
export async function record(
  previous: CheckState,
  check: string,
  typed: Typed,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
): Promise<Outcome> {
  const kept = keptFor(previous, check);
  const { command: before, unanswered: doubt } = kept;
  const checked = resultBody(typed);
  if ("missing" in checked)
    return next({ ...kept, last: { typed, ending: { kind: "missing", fields: checked.missing } } });
  const { body } = checked;
  const command = await keyFor(before, await digestOf({ check, body }), press);
  // The answer isn't read: the page reads the price again (`reread`).
  const result = await call<unknown>("recordStudioPriceCheck", {
    method: "post",
    path: `/v1/studio/price-checks/${encodeURIComponent(check)}/result`,
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  const unanswered = unansweredAfter(doubt, command.key, answerOf(result), press);
  const base = { check, command, ...(unanswered === undefined ? {} : { unanswered }) };
  const ending = (how: Ending, reread = false, state: CheckState = base) =>
    next({ ...state, last: { typed, ending: how } }, reread);
  if (result.ok) return ending({ kind: "done" }, true);
  if (result.kind === "unreachable") return ending({ kind: "unknown" });
  const { code, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return ending({ kind: "forbidden", roles: await viewerRoles(), reference });
    case "STATE_CONFLICT":
      // `unanswered` here is an earlier attempt still in doubt (this answer settled its own key).
      return ending({ kind: "conflict", uncertain: unanswered !== undefined }, true);
    case "NOT_FOUND":
      return ending({ kind: "gone" });
    case "IDEMPOTENCY_MISMATCH":
      // Not expected (keyFor changes the key with the body), but a new key is the way out.
      return ending({ kind: "refused", reference }, false, { ...base, command: { key: randomUUID(), sentFor: null } });
    default:
      if (code === "INVALID_REQUEST" && result.error.param === "note") {
        return ending({ kind: "missing", fields: ["note"] });
      }
      return ending({ kind: "refused", reference });
  }
}
