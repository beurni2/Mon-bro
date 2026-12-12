// S02 / Approbation d'une photo's decision on Studio's server (cat §4.1, §4.2; ADR-046; T6, T54,
// T71): approve a checked image, with what it shows, its rights basis, its source and its French alt
// text, once the operator checked its identity; or refuse it with a reason. The server action
// (./actions.ts) runs it for the image's form (./decision.tsx).
// - One command, `decideCatalogImage`, with `If-Match` the image's version as the page read it, and
//   an Idempotency-Key kept while the image, that version and the body are the same (src/command.ts
//   keyFor): a double press or a retry after a lost answer gets the first receipt, never a second
//   decision. An image that moved since the page read it answers VERSION_CONFLICT; one decided
//   meanwhile, STATE_CONFLICT.
// - An attempt that got no answer may have been recorded: the page says so, and a retry with nothing
//   changed sends the same key, whose answer settles it. Until then it stays in doubt (`unanswered`,
//   src/command.ts unansweredAfter); a conflict then says the decision recorded may be the
//   operator's own.
// - Done and either conflict read the image again (`reread`), so the page shows what the API now
//   says; what was typed is kept on every failure. INVALID_REQUEST naming a field is said at it
//   (`shows`: the variant chosen can't take the image). NOT_FOUND says the image is gone where the
//   form was; FORBIDDEN shows the refused state without signing out; both end the step. 401 ends the
//   session, which only the caller can act on.
import { randomUUID } from "node:crypto";

import { call, type CatalogImageBody } from "../../../../../src/api.ts";
import {
  commandOf,
  digestOf,
  keyFor,
  settlesDoubt,
  unansweredAfter,
  unansweredOf,
  type CommandKey,
} from "../../../../../src/command.ts";
import { decisionBody, photoIdOf, type DecisionField, type DecisionTyped } from "../../../../../src/photos.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";

/** How the last send ended, as the page says it. */
export type Result =
  | { readonly kind: "done"; readonly outcome: "approve" | "reject" }
  /** Fields the send lacked; `variantRefused` when the API refused the variant chosen (`shows`). */
  | { readonly kind: "missing"; readonly fields: readonly DecisionField[]; readonly variantRefused?: boolean }
  /** No answer: the decision may have been recorded. */
  | { readonly kind: "unknown" }
  /** VERSION_CONFLICT or STATE_CONFLICT: the image moved or was decided meanwhile; `uncertain` when
   * an attempt of this page's got no answer, so the decision recorded may be the operator's own. */
  | { readonly kind: "conflict"; readonly uncertain: boolean }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "forbidden"; readonly roles: readonly StudioRole[] | null; readonly reference: string };

export interface DecisionState {
  /** The image the key is for: a state from another image's page sends nothing under its key. */
  readonly image?: string;
  /** The key and the body (with the version) it was last sent with (T54); none before the first send. */
  readonly command?: CommandKey;
  /** The key of an attempt that got no answer, "*" for several. */
  readonly unanswered?: string;
  /** The last send: what was typed, and how it ended. */
  readonly last?: { readonly typed: DecisionTyped; readonly result: Result };
}

/** A send's result: the next state, or the session's end; and whether to read the image again. */
export type DecisionOutcome =
  { readonly ended: true } | { readonly ended: false; readonly state: DecisionState; readonly reread: boolean };

/** The page's state before its first send: the first send makes the key, on Studio's server. */
export const UNSENT: DecisionState = {};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The state the form was sent from, as the browser sent it back, checked before it's used: the
 * image, its key and the attempt in doubt; anything else is the state before any send. What was
 * typed comes from the form, never from here. */
export function stateOf(value: unknown): DecisionState {
  if (!isRecord(value)) return UNSENT;
  const image = photoIdOf(value["image"]);
  const command = commandOf(value["command"]);
  if (image === null || command === null) return UNSENT;
  return { image, command, ...unansweredOf(value["unanswered"]) };
}

/** The version a form carries, or null for anything Studio wouldn't send. */
export function versionOf(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,8}$/u.test(value)) return null;
  return Number(value);
}

/** The field an INVALID_REQUEST names, as the form says it. */
function fieldOf(param: string | undefined): DecisionField | null {
  if (param === undefined) return null;
  if (param === "shows" || param.startsWith("shows.")) return "variant";
  const fields: Readonly<Record<string, DecisionField>> = {
    rights_basis: "rights",
    source: "source",
    alt_text: "alt",
    reason: "reason",
  };
  return fields[param] ?? null;
}

const next = (state: DecisionState, reread = false): DecisionOutcome => ({ ended: false, state, reread });

/** Sends the decision on `image` at `version` from what the form held. */
export async function decide(
  previous: DecisionState,
  image: string,
  version: number,
  typed: DecisionTyped,
  token: string,
  mock: string | undefined,
): Promise<DecisionOutcome> {
  // A state from another image's page keeps nothing: its key is that image's.
  const from = previous.image === image ? previous : UNSENT;
  const kept = {
    image,
    ...(from.command === undefined ? {} : { command: from.command }),
    ...(from.unanswered === undefined ? {} : { unanswered: from.unanswered }),
  };
  const checked = decisionBody(typed);
  if ("missing" in checked) {
    return next({ ...kept, last: { typed, result: { kind: "missing", fields: checked.missing } } });
  }
  const { body } = checked;
  const current = from.command ?? { key: randomUUID(), sentFor: null };
  const command = keyFor(current, await digestOf({ image, version, body }), randomUUID);
  const result = await call<CatalogImageBody>("decideCatalogImage", {
    method: "post",
    path: `/v1/studio/catalog-images/${encodeURIComponent(image)}/decisions`,
    body,
    token,
    idempotencyKey: command.key,
    ifMatch: version,
    mock,
  });
  const unanswered = unansweredAfter(
    from.unanswered,
    command.key,
    result.ok || (result.kind === "error" && settlesDoubt(result.error.code)),
  );
  const base = { image, command, ...(unanswered === undefined ? {} : { unanswered }) };
  const ending = (outcome: Result, reread = false, state: DecisionState = base) =>
    next({ ...state, last: { typed, result: outcome } }, reread);
  if (result.ok) return ending({ kind: "done", outcome: body.outcome }, true);
  if (result.kind === "unreachable") return ending({ kind: "unknown" });
  const { code, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return ending({ kind: "forbidden", roles: await viewerRoles(), reference });
    case "VERSION_CONFLICT":
    case "STATE_CONFLICT":
      // `unanswered` here is an earlier attempt still in doubt (this answer settled its own key).
      return ending({ kind: "conflict", uncertain: unanswered !== undefined }, true);
    case "NOT_FOUND":
      return ending({ kind: "gone" });
    case "IDEMPOTENCY_MISMATCH":
      // Not expected (keyFor changes the key with the body), but a new key is the way out.
      return ending({ kind: "refused", reference }, false, { ...base, command: { key: randomUUID(), sentFor: null } });
    default: {
      const field = code === "INVALID_REQUEST" ? fieldOf(result.error.param) : null;
      if (field !== null) {
        return ending({ kind: "missing", fields: [field], ...(field === "variant" ? { variantRefused: true } : {}) });
      }
      return ending({ kind: "refused", reference });
    }
  }
}
