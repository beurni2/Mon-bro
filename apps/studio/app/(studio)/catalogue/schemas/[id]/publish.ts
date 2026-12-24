// S02 / Schémas de catégorie's publication, on Studio's server (F23; cat §3.1; T1, T54, T64): the
// category's draft schema published, as read. The server action (./actions.ts) runs it for the page's
// form, which names the category, the version the page read and the draft's number.
// - publishCategorySchema is idempotent and versioned: one Idempotency-Key while the body and the
//   version read are the same (src/command.ts keyFor), `If-Match` the category's version. A send that
//   got no answer stays in doubt until an answer to its own key settles it (unansweredAfter), and its
//   retry sends the same key, so the API answers with the first receipt, never a second publication.
// - Studio asks a reason, as for every change (the contract's is optional).
// - VERSION_CONFLICT (or a draft number the API no longer has) means the draft changed since the page
//   read it: the page reads it again, the reason kept; STATE_CONFLICT means there's no draft any more,
//   perhaps published by the attempt in doubt; NOT_FOUND, the category is gone (T7); FORBIDDEN shows
//   the refused state without signing out; 401 ends the session. An answer about another category, or
//   without the version published, shows nothing as done. A version published opens the category's
//   page again, which says so.
import { randomUUID } from "node:crypto";

import { call, type ApiResult } from "../../../../../src/api.ts";
import {
  answerOf,
  cleanReason,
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
  uncertainIf,
} from "../../../../../src/command.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { categoryIdOf, type StudioCategory } from "../../../../../src/schemas.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";

/** What the form publishes: the category, the version the page read, the draft's number. */
export interface PublishTarget {
  readonly categoryId: string;
  readonly version: number;
  readonly draftNumber: number;
}

export type PublishProblem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  /** The draft changed since the page read it: the page reads it again. */
  | { readonly kind: "changed" }
  /** No draft any more: published meanwhile, perhaps by the attempt in doubt. */
  | { readonly kind: "noDraft" }
  | { readonly kind: "gone" };

export type PublishState =
  | {
      readonly view: "form";
      readonly command: CommandKey;
      /** The reason as typed, kept on every outcome but success. */
      readonly reason: string;
      readonly reasonMissing?: true;
      readonly problem?: PublishProblem;
      /** The key of an attempt that got no answer, "*" for several: it may have gone through. */
      readonly unanswered?: string;
    }
  | {
      readonly view: "refused";
      readonly roles: readonly StudioRole[] | null;
      readonly reference: string;
      /** An earlier send that got no answer is still in doubt. */
      readonly uncertain?: true;
    };

export type FormState = Extract<PublishState, { view: "form" }>;

/** What the page's form holds after an action: the state, and whether the page reads the category again. */
export interface PublishResult {
  readonly state: PublishState;
  readonly reread?: true;
}

export type PublishOutcome =
  | { readonly ended: true }
  /** The version published: the category's page opens again and says so. */
  | { readonly ended: false; readonly published: number }
  /** `reread`: the page reads the category again (the draft changed, or was published). */
  | { readonly ended: false; readonly state: PublishState; readonly reread?: true };

const POSITIVE = /^[1-9][0-9]{0,8}$/u;

/** The target as the form sent it, checked; null for anything Studio wouldn't send. */
export function targetOf(category: string, version: string, draft: string): PublishTarget | null {
  const categoryId = categoryIdOf(category);
  if (categoryId === null || !POSITIVE.test(version) || !POSITIVE.test(draft)) return null;
  return { categoryId, version: Number(version), draftNumber: Number(draft) };
}

/** A new form, with a new key. */
export function startPublish(): FormState {
  return { view: "form", command: { key: randomUUID(), sentFor: null }, reason: "" };
}

/** The state the browser sent back: its key, its doubt and the reason typed; anything else starts a
 * new form. A refused state starts again too: the page shows the category as read. */
export function publishStateOf(value: unknown): FormState {
  if (typeof value === "object" && value !== null && (value as { view?: unknown }).view === "form") {
    const record = value as Record<string, unknown>;
    const command = commandOf(record["command"]);
    const reason = typeof record["reason"] === "string" ? clip(record["reason"], REASON_MAX + 100) : "";
    if (command !== null) return { view: "form", command, reason, ...unansweredOf(record["unanswered"]) };
  }
  return startPublish();
}

const failedWith = (result: Exclude<ApiResult<unknown>, { ok: true }>) =>
  result.kind === "error" ? result.error.code : "unreachable";

/** Publishes the draft the page read, with the reason typed. */
export async function publish(
  from: FormState,
  target: PublishTarget,
  typed: string,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
): Promise<PublishOutcome> {
  const reasonKept = clip(typed, REASON_MAX + 100);
  const kept = { view: "form", command: from.command, reason: reasonKept, ...unansweredOf(from.unanswered) } as const;
  const reason = cleanReason(typed);
  if (reason === null) return { ended: false, state: { ...kept, reasonMissing: true } };
  const body = { draft_number: target.draftNumber, reason };
  const command = await keyFor(from.command, await digestOf({ body, version: target.version }), press);
  const result = await call<StudioCategory>("publishCategorySchema", {
    method: "post",
    path: `/v1/studio/categories/${encodeURIComponent(target.categoryId)}/schema-publications`,
    body,
    token,
    idempotencyKey: command.key,
    ifMatch: target.version,
    mock,
  });
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result), press);
  const doubt = unanswered === undefined ? {} : { unanswered };
  const form = (problem: PublishProblem, next: CommandKey = command): FormState => ({
    view: "form",
    command: next,
    reason: reasonKept,
    ...doubt,
    problem,
  });
  if (result.ok) {
    const schema = result.data.schema;
    if (
      result.data.id !== target.categoryId ||
      schema?.number !== target.draftNumber ||
      schema.published_at === undefined
    ) {
      // Not the answer to this publication: shown as not received, its key kept in doubt.
      const still = unansweredAfter(from.unanswered, command.key, false, press);
      return {
        ended: false,
        state: { view: "form", command, reason: reasonKept, ...unansweredOf(still), problem: { kind: "unreachable" } },
      };
    }
    return { ended: false, published: schema.number };
  }
  switch (failedWith(result)) {
    case "unreachable":
      return { ended: false, state: form({ kind: "unreachable" }) };
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return {
        ended: false,
        state: {
          view: "refused",
          roles: await viewerRoles(),
          reference: result.kind === "error" ? result.error.request_id : "",
          ...uncertainIf(unanswered !== undefined),
        },
      };
    case "VERSION_CONFLICT":
      return { ended: false, reread: true, state: form({ kind: "changed" }) };
    case "INVALID_REQUEST":
      // The draft's number the page read is no longer the draft's: it changed since.
      if (result.kind === "error" && result.error.param === "draft_number") {
        return { ended: false, reread: true, state: form({ kind: "changed" }) };
      }
      return { ended: false, state: form({ kind: "refused", reference: requestId(result) }) };
    case "STATE_CONFLICT":
      return { ended: false, reread: true, state: form({ kind: "noDraft" }) };
    case "NOT_FOUND":
      return { ended: false, state: form({ kind: "gone" }) };
    case "IDEMPOTENCY_MISMATCH":
      return {
        ended: false,
        state: form({ kind: "refused", reference: requestId(result) }, { key: randomUUID(), sentFor: null }),
      };
    default:
      return { ended: false, state: form({ kind: "refused", reference: requestId(result) }) };
  }
}

function requestId(result: Exclude<ApiResult<unknown>, { ok: true }>): string {
  return result.kind === "error" ? result.error.request_id : "";
}
