// S02 / Schémas de catégorie's new category, on Studio's server (cat §3.1; FQ76; T54): a category
// under a parent at most two deep, its schema starting as an empty draft. The server action
// (./actions.ts) runs it for the page's form.
// - createStudioCategory carries an Idempotency-Key, kept while the body is the same (src/command.ts
//   keyFor): a double press or a retry after a lost answer gets the first receipt, never a second
//   category. While an attempt is in doubt, only the same body is sent again: another would need
//   another key and could make a second category, so Studio says to look in the tree first.
// - INVALID_REQUEST naming `name` is a name the parent already holds (the api lane folds names); naming
//   `parent_id`, a parent already three deep; NOT_FOUND, a parent gone. FORBIDDEN shows the refused
//   state without signing out; 401 ends the session.
import { randomUUID } from "node:crypto";

import { call } from "../../../../../src/api.ts";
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
} from "../../../../../src/command.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { categoryIdOf, nameOf, NAME_MAX, type SchemaInvalid, type StudioCategory } from "../../../../../src/schemas.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";

export type CreateProblem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  /** An attempt is in doubt and the form changed since: nothing sent. */
  | { readonly kind: "doubtChanged" };

/** The fields a creation refuses: the name (as typed, or taken), the parent (too deep, or gone). */
export interface CreateInvalid {
  readonly name?: SchemaInvalid | "taken";
  readonly parent?: "tooDeep" | "gone";
}

export type CreateState =
  | {
      readonly view: "form";
      readonly command: CommandKey;
      /** What was typed, kept on every outcome but success. */
      readonly name: string;
      readonly parent: string;
      readonly invalid?: CreateInvalid;
      readonly problem?: CreateProblem;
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

export type FormState = Extract<CreateState, { view: "form" }>;

export type CreateOutcome =
  | { readonly ended: true }
  | { readonly ended: false; readonly created: string }
  | { readonly ended: false; readonly state: CreateState };

const stay = (state: CreateState): CreateOutcome => ({ ended: false, state });

/** The state the browser sent back: its key and its doubt; anything else is a new form with a new key. */
export function createStateOf(value: unknown): FormState {
  if (typeof value === "object" && value !== null && (value as { view?: unknown }).view === "form") {
    const record = value as Record<string, unknown>;
    const command = commandOf(record["command"]);
    if (command !== null) {
      return { view: "form", command, name: "", parent: "", ...unansweredOf(record["unanswered"]) };
    }
  }
  return { view: "form", command: { key: randomUUID(), sentFor: null }, name: "", parent: "" };
}

/** Creates the category the form describes, or says what it lacks. `parent` is "" for a top one. */
export async function createCategory(
  from: FormState,
  typedName: string,
  typedParent: string,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
): Promise<CreateOutcome> {
  const typed = { name: typedName.slice(0, NAME_MAX + 100), parent: typedParent.slice(0, 64) };
  const kept = { view: "form", command: from.command, ...typed, ...unansweredOf(from.unanswered) } as const;
  const name = nameOf(typedName);
  const parentId = typedParent === "" ? null : categoryIdOf(typedParent);
  const invalid: CreateInvalid = {
    ...("invalid" in name ? { name: name.invalid } : {}),
    ...(typedParent !== "" && parentId === null ? { parent: "gone" as const } : {}),
  };
  if ("invalid" in name || (typedParent !== "" && parentId === null)) return stay({ ...kept, invalid });
  const body = { name: name.name, ...(parentId === null ? {} : { parent_id: parentId }) };
  const digest = await digestOf(body);
  if (from.unanswered !== undefined && from.command.sentFor !== null && from.command.sentFor !== digest) {
    return stay({ ...kept, problem: { kind: "doubtChanged" } });
  }
  const command = await keyFor(from.command, digest, press);
  const result = await call<StudioCategory>("createStudioCategory", {
    method: "post",
    path: "/v1/studio/categories",
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  if (result.ok) {
    const id = categoryIdOf(result.data.id);
    if (id !== null) return { ended: false, created: id };
    // Created, but with an id Studio wouldn't open: kept in doubt, so a retry gets the same receipt.
    const still = unansweredAfter(from.unanswered, command.key, false, press);
    return stay({ view: "form", command, ...typed, ...unansweredOf(still), problem: { kind: "unreachable" } });
  }
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result), press);
  const doubt = unanswered === undefined ? {} : { unanswered };
  const form = (fields: Pick<FormState, "invalid" | "problem">, next: CommandKey = command): CreateOutcome =>
    stay({ view: "form", command: next, ...typed, ...doubt, ...fields });
  if (result.kind === "unreachable") return form({ problem: { kind: "unreachable" } });
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return stay({
        view: "refused",
        roles: await viewerRoles(),
        reference: result.error.request_id,
        ...uncertainIf(unanswered !== undefined),
      });
    case "INVALID_REQUEST":
      if (result.error.param === "name") return form({ invalid: { name: "taken" } });
      if (result.error.param === "parent_id") return form({ invalid: { parent: "tooDeep" } });
      return form({ problem: { kind: "refused", reference: result.error.request_id } });
    case "NOT_FOUND":
      return form({ invalid: { parent: "gone" } });
    case "IDEMPOTENCY_MISMATCH":
      return form(
        { problem: { kind: "refused", reference: result.error.request_id } },
        { key: randomUUID(), sentFor: null },
      );
    default:
      return form({ problem: { kind: "refused", reference: result.error.request_id } });
  }
}
