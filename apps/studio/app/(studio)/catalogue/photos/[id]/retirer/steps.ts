// S02 / Photo retirée on Studio's server (handoff 3's F27; cat §4.3; ADR-046; T6, T54, T72): revoke an
// approved image for its rights or its accuracy, with the operator's reason and what the entries that
// show it show instead: an approved image allowed on each of them, or the labelled placeholder. The
// server action (./actions.ts) runs it for the page's form (./flow.tsx).
// - One command, `revokeCatalogImage`, with `If-Match` the image's version as the page read it, and an
//   Idempotency-Key kept while the image, that version and the body are the same (src/command.ts
//   keyFor): a double press or a retry after a lost answer gets the first receipt, never a second
//   revocation.
// - A revocation that got no answer may have been made: the page says so, and a retry with nothing
//   changed sends the same key, whose answer settles it. Until then it stays in doubt (`unanswered`,
//   src/command.ts unansweredAfter), and an image found revoked says it may be the operator's own.
// - VERSION_CONFLICT (the image changed since the page read it) and INVALID_REQUEST naming
//   `replacement_image_id` (the replacement no longer fits each entry) read the page again (`reread`),
//   so the entries and the replacements shown are the API's now; what was typed is kept on every
//   failure. STATE_CONFLICT (the image isn't approved now) ends the form; NOT_FOUND says the image is
//   gone (T7); FORBIDDEN shows the refused state without signing out. 401 ends the session, which only
//   the caller can act on.
// - The revocation made shows F27 from its answer (src/revocation.ts pickRevocation): the image's
//   record no longer lists the entries that showed it, so only the answer can say what each shows now.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import { call, type CatalogImageRevocationBody } from "../../../../../../src/api.ts";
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
  uncertainIf,
} from "../../../../../../src/command.ts";
import {
  pickRevocation,
  revokeBody,
  type Revocation,
  type RevokeField,
  type RevokeTyped,
} from "../../../../../../src/revocation.ts";
import type { StudioRole } from "../../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";

/** How the last send from the form ended, when the form stays. */
export type Result =
  /** Fields the send lacked; `replacementRefused` when the API refused the replacement chosen. */
  | { readonly kind: "missing"; readonly fields: readonly RevokeField[]; readonly replacementRefused?: true }
  /** No answer: the revocation may have been made. */
  | { readonly kind: "unknown" }
  /** VERSION_CONFLICT: the image changed since the page read it, which is read again. */
  | { readonly kind: "changed" }
  /** The image isn't there any more, or this account can't see it (T7). */
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string };

export type RevokeState =
  | {
      readonly view: "form";
      /** The image the key is for: a state from another image's page sends nothing under its key. */
      readonly image: string;
      /** The key and the body (with the version) it was last sent with (T54); none before a send. */
      readonly command?: CommandKey;
      /** The key of an attempt that got no answer, "*" for several. */
      readonly unanswered?: string;
      /** The last send: what was typed, and how it ended. */
      readonly last?: { readonly typed: RevokeTyped; readonly result: Result };
    }
  /** STATE_CONFLICT: the image isn't approved any more; `uncertain` when an attempt of this page's got
   * no answer, so the revocation found may be the operator's own. */
  | { readonly view: "decided"; readonly image: string; readonly uncertain?: true }
  /** The revocation made: its answer, as F27 shows it, or null when Studio couldn't read it; the
   * replacement the operator named; and when it took effect, in words ("2 décembre à 11 h"). */
  | {
      readonly view: "revoked";
      readonly image: string;
      readonly revocation: Revocation | null;
      readonly named: string | null;
      readonly at: string | null;
    }
  | {
      readonly view: "refused";
      readonly image: string;
      readonly roles: readonly StudioRole[] | null;
      /** The refusal's request id, for an administrator to look up. */
      readonly reference: string;
      /** An earlier send that got no answer is still in doubt. */
      readonly uncertain?: true;
    };

/** A send's result: the next state, or the session's end; and whether to read the page again. */
export type RevokeOutcome =
  { readonly ended: true } | { readonly ended: false; readonly state: RevokeState; readonly reread: boolean };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The page's state before its first send, for `image`. */
export const unsent = (image: string): RevokeState => ({ view: "form", image });

/** The state the form was sent from, as the browser sent it back, checked before it's used: for
 * `image`, the form's key and the attempt in doubt; anything else is the state before any send. What
 * was typed comes from the form, never from here. */
export function stateOf(value: unknown, image: string): Extract<RevokeState, { view: "form" }> {
  const start = { view: "form", image } as const;
  if (!isRecord(value) || value["view"] !== "form" || value["image"] !== image) return start;
  const command = commandOf(value["command"]);
  if (command === null) return start;
  return { view: "form", image, command, ...unansweredOf(value["unanswered"]) };
}

/** False for a state the page shows no form in (the revocation made, the image decided meanwhile,
 * the refused state): a send queued behind it does nothing. */
export function fromForm(value: unknown): boolean {
  return !isRecord(value) || value["view"] === undefined || value["view"] === "form";
}

/** The version a form carries, or null for anything Studio wouldn't send. */
export function versionOf(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,8}$/u.test(value)) return null;
  return Number(value);
}

const next = (state: RevokeState, reread = false): RevokeOutcome => ({ ended: false, state, reread });

/** Revokes `image` at `version` with what the form held. */
export async function revoke(
  from: Extract<RevokeState, { view: "form" }>,
  version: number,
  typed: RevokeTyped,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
): Promise<RevokeOutcome> {
  const { image } = from;
  const kept = {
    view: "form",
    image,
    ...(from.command === undefined ? {} : { command: from.command }),
    ...(from.unanswered === undefined ? {} : { unanswered: from.unanswered }),
  } as const;
  const checked = revokeBody(typed);
  if ("missing" in checked)
    return next({ ...kept, last: { typed, result: { kind: "missing", fields: checked.missing } } });
  const { body } = checked;
  const command = await keyFor(from.command, await digestOf({ image, version, body }), press);
  const result = await call<CatalogImageRevocationBody>("revokeCatalogImage", {
    method: "post",
    path: `/v1/studio/catalog-images/${encodeURIComponent(image)}/revocations`,
    body,
    token,
    idempotencyKey: command.key,
    ifMatch: version,
    mock,
  });
  if (result.ok) {
    const revocation = pickRevocation(result.data);
    if (revocation !== null && revocation.id !== image) {
      // Not this image's revocation: nothing shows as done, and the attempt stays in doubt.
      const unanswered = unansweredAfter(from.unanswered, command.key, false, press);
      return next({
        view: "form",
        image,
        command,
        ...unansweredOf(unanswered),
        last: { typed, result: { kind: "unknown" } },
      });
    }
    const at = revocation === null ? null : formatDateTime(revocation.revokedAt, { now: revocation.serverTime });
    return next({ view: "revoked", image, revocation, named: body.replacement_image_id ?? null, at });
  }
  // A throttle comes before the key is looked up (src/command.ts answerOf): this attempt wasn't
  // made, and it says nothing of one in doubt before it, which stays so.
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result), press);
  const base = { view: "form", image, command, ...(unanswered === undefined ? {} : { unanswered }) } as const;
  const ending = (outcome: Result, reread = false, state: Extract<RevokeState, { view: "form" }> = base) =>
    next({ ...state, last: { typed, result: outcome } }, reread);
  if (result.kind === "unreachable") return ending({ kind: "unknown" });
  const { code, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return next({
        view: "refused",
        image,
        roles: await viewerRoles(),
        reference,
        ...uncertainIf(unanswered !== undefined),
      });
    case "STATE_CONFLICT":
      // `unanswered` here is an earlier attempt still in doubt (this answer settled its own key).
      return next({ view: "decided", image, ...uncertainIf(unanswered !== undefined) }, true);
    case "VERSION_CONFLICT":
      return ending({ kind: "changed" }, true);
    case "NOT_FOUND":
      return ending({ kind: "gone" });
    case "IDEMPOTENCY_MISMATCH":
      // Not expected (keyFor changes the key with the body), but a new key is the way out.
      return ending({ kind: "refused", reference }, false, { ...base, command: { key: randomUUID(), sentFor: null } });
    case "INVALID_REQUEST":
      if (result.error.param === "reason") return ending({ kind: "missing", fields: ["reason"] });
      if (result.error.param === "replacement_image_id") {
        return ending({ kind: "missing", fields: ["replacement"], replacementRefused: true }, true);
      }
      return ending({ kind: "refused", reference });
    default:
      return ending({ kind: "refused", reference });
  }
}
