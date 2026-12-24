// S02 / Types de boutique on Studio's server (handoff 3's F24; cat §2.1, §3.1; T54, T65): a shop type
// changed or created. The server actions (./actions.ts) run these for the pages' forms.
// - A change is updateShopType: a PATCH with `If-Match` the version the form was made against and no
//   key (the contract's operation is versioned, not idempotent), with only the fields the form
//   changed and the reason (src/shop-types.ts changeBody). The type is read first, so one changed
//   meanwhile sends nothing: if an attempt was in doubt and the type now says what the form says, the
//   change is done; otherwise the page shows the type as it is now, lays it under the fields the
//   operator didn't touch (the form sends what it started from, src/shop-types.ts `rebased`), keeps
//   the ones they changed, and takes the version now read, so a second press is the operator's and
//   never undoes another operator's change unseen. A change that got no answer is in doubt until a
//   read or an answer settles it: a throttle comes before the change is looked at (src/command.ts
//   settlesDoubt), and a version conflict may be the attempt in doubt itself.
// - A creation is createShopType, idempotent: one Idempotency-Key, made with the page and kept while
//   the body is the same (src/command.ts keyFor), so a double press or a retry gets the first receipt.
//   While an attempt is in doubt, only the same body is sent again.
// - INVALID_REQUEST naming `name` is a name another type has (the api lane folds names); naming
//   `category_ids`, a category that isn't one; naming `family_ids`, a family archived or gone. NOT_FOUND
//   is a type gone (T7). FORBIDDEN shows the refused state; 401 ends the session.
import { randomUUID } from "node:crypto";

import { call, type ApiResult, type StudioShopTypeBody, type StudioShopTypeListBody } from "../../../../src/api.ts";
import {
  answerOf,
  type CommandKey,
  commandOf,
  digestOf,
  keyFor,
  type Press,
  pressOf,
  settlesDoubt,
  unansweredAfter,
  unansweredOf,
  uncertainIf,
} from "../../../../src/command.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { categoryIdOf } from "../../../../src/schemas.ts";
import {
  changeBody,
  checkedType,
  createBody,
  pickedShopType,
  pickedShopTypes,
  rebased,
  sameAsForm,
  type CheckedType,
  type PickedShopType,
  type ShopTypeFamily,
  type TypeBase,
  type TypeForm,
  type TypeInvalid,
} from "../../../../src/shop-types.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

/** A type as read again when it changed since the form was made: what it says now. */
export interface CurrentType {
  readonly name: string;
  readonly categoryIds: readonly string[];
  readonly families: readonly ShopTypeFamily[];
}

export type TypeProblem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string | null }
  /** The form says what the type says already: nothing sent. */
  | { readonly kind: "unchanged" }
  | { readonly kind: "gone" }
  /** Changed by someone else since the form was made: nothing sent. */
  | { readonly kind: "changed"; readonly current: CurrentType }
  /** A creation is in doubt and the form changed since: nothing sent. */
  | { readonly kind: "doubtChanged" };

export type SaveState =
  | {
      readonly view: "form";
      /** The version the next press sends as `If-Match`: the form's, or the one read since. */
      readonly version?: number;
      /** What was typed, kept on every outcome but success, so a page drawn again shows it. */
      readonly typed?: TypeForm;
      readonly invalid?: TypeInvalid;
      readonly problem?: TypeProblem;
      /** A change got no answer: it may have gone through. */
      readonly unanswered?: true;
    }
  | {
      readonly view: "refused";
      readonly roles: readonly StudioRole[] | null;
      readonly reference: string;
      /** An earlier send that got no answer is still in doubt. */
      readonly uncertain?: true;
    };

export type SaveOutcome =
  | { readonly ended: true }
  | { readonly ended: false; readonly saved: string }
  | { readonly ended: false; readonly state: SaveState };

/** What a change's form names: the type, and the version the form was made against. */
export interface SaveTarget {
  readonly typeId: string;
  readonly version: number;
}

const POSITIVE = /^[1-9][0-9]{0,8}$/u;

export function saveTargetOf(type: string, version: string): SaveTarget | null {
  const typeId = categoryIdOf(type);
  if (typeId === null || !POSITIVE.test(version)) return null;
  return { typeId, version: Number(version) };
}

/** Whether the state the browser sent back says a change is in doubt; nothing else is read from it. */
export function doubtOf(previous: unknown): boolean {
  return (
    typeof previous === "object" &&
    previous !== null &&
    (previous as { view?: unknown }).view === "form" &&
    (previous as { unanswered?: unknown }).unanswered === true
  );
}

const stay = (state: SaveState): SaveOutcome => ({ ended: false, state });

type Failed = Exclude<ApiResult<unknown>, { ok: true }>;

/** What a read or a change that failed leads to; `doubt`, whether one is still in doubt. */
async function failure(failed: Failed, typed: TypeForm, doubt: boolean): Promise<SaveOutcome> {
  const kept = { view: "form" as const, typed, ...(doubt ? { unanswered: true as const } : {}) };
  if (failed.kind === "unreachable") return stay({ ...kept, problem: { kind: "unreachable" } });
  switch (failed.error.code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return stay({
        view: "refused",
        roles: await viewerRoles(),
        reference: failed.error.request_id,
        ...uncertainIf(doubt),
      });
    case "NOT_FOUND":
      return stay({ ...kept, problem: { kind: "gone" } });
    default:
      return stay({ ...kept, problem: { kind: "refused", reference: failed.error.request_id } });
  }
}

/** The type as read now, when it moved since the form was made: done if an attempt was in doubt and
 * it says what the form says; else shown as changed, laid under the fields the operator didn't touch,
 * and the version now read taken. Someone else's identical change isn't this operator's: it's shown,
 * and their reason is never claimed recorded. */
function moved(
  type: PickedShopType,
  checked: CheckedType,
  typed: TypeForm,
  base: TypeBase | null,
  doubt: boolean,
): SaveOutcome {
  if (doubt && sameAsForm(type, checked)) return { ended: false, saved: type.id };
  const current = { name: type.name, categoryIds: type.categoryIds, families: type.families };
  return stay({
    view: "form",
    version: type.version,
    typed: rebased(typed, checked, base, type),
    problem: { kind: "changed", current },
    ...(doubt ? { unanswered: true as const } : {}),
  });
}

/** The type the form names, read now: picked, gone, or a failure. */
async function readType(
  typeId: string,
  token: string,
  mock: string | undefined,
): Promise<{ readonly type: PickedShopType | null } | { readonly failed: Failed } | { readonly broken: true }> {
  const read = await call<StudioShopTypeListBody>("listStudioShopTypes", {
    method: "get",
    path: "/v1/studio/shop-types",
    token,
    mock,
  });
  if (!read.ok) return { failed: read };
  const types = pickedShopTypes(read.data);
  if (types === null) return { broken: true };
  return { type: types.find((type) => type.id === typeId) ?? null };
}

/** Saves the form's change to the type, or says why not. `base`: what the form started from;
 * `doubt`: an earlier change got no answer. */
export async function saveType(
  target: SaveTarget,
  typed: TypeForm,
  base: TypeBase | null,
  doubt: boolean,
  token: string,
  mock: string | undefined,
): Promise<SaveOutcome> {
  const kept = { view: "form" as const, typed, ...(doubt ? { unanswered: true as const } : {}) };
  const verdict = checkedType(typed);
  if ("invalid" in verdict) return stay({ ...kept, invalid: verdict.invalid });
  const { checked } = verdict;
  const read = await readType(target.typeId, token, mock);
  if ("failed" in read) return failure(read.failed, typed, doubt);
  if ("broken" in read) return stay({ ...kept, problem: { kind: "refused", reference: null } });
  if (read.type === null) return stay({ ...kept, problem: { kind: "gone" } });
  const type = read.type;
  if (type.version !== target.version) return moved(type, checked, typed, base, doubt);
  // At the form's version: nothing in doubt went through, as it would have moved the version.
  const body = changeBody(type, checked);
  if (body === null) return stay({ view: "form", typed, problem: { kind: "unchanged" } });
  const result = await call<StudioShopTypeBody>("updateShopType", {
    method: "patch",
    path: `/v1/studio/shop-types/${encodeURIComponent(target.typeId)}`,
    body,
    token,
    ifMatch: target.version,
    mock,
  });
  if (result.ok) {
    if (pickedShopType(result.data)?.id === target.typeId) return { ended: false, saved: target.typeId };
    // Not the answer to this change: kept in doubt, so the next press reads the type first.
    return stay({ view: "form", typed, problem: { kind: "unreachable" }, unanswered: true });
  }
  if (result.kind === "unreachable") {
    return stay({ view: "form", typed, problem: { kind: "unreachable" }, unanswered: true });
  }
  const settled = { view: "form" as const, typed };
  switch (result.error.code) {
    case "VERSION_CONFLICT": {
      // The type moved between the read and the change: perhaps by the attempt in doubt itself, so
      // the doubt stays until the type read again settles it.
      const conflicted = { ...settled, ...(doubt ? { unanswered: true as const } : {}) };
      const again = await readType(target.typeId, token, mock);
      if ("failed" in again) return failure(again.failed, typed, doubt);
      if ("broken" in again || again.type === null) {
        return stay({
          ...conflicted,
          problem: "broken" in again ? { kind: "refused", reference: null } : { kind: "gone" },
        });
      }
      if (again.type.version !== target.version) return moved(again.type, checked, typed, base, doubt);
      // Still at the form's version: the answers disagree, and nothing is claimed.
      return stay({ ...conflicted, problem: { kind: "refused", reference: result.error.request_id } });
    }
    case "INVALID_REQUEST":
      if (result.error.param === "name") return stay({ ...settled, invalid: { name: "taken" } });
      if (result.error.param === "category_ids") return stay({ ...settled, invalid: { categories: "refused" } });
      if (result.error.param === "family_ids") return stay({ ...settled, invalid: { families: "refused" } });
      return stay({ ...settled, problem: { kind: "refused", reference: result.error.request_id } });
    default:
      // A throttle comes before the change is looked at: an earlier change in doubt stays so.
      return failure(result, typed, doubt && !settlesDoubt(result.error.code));
  }
}

export type CreateState =
  | {
      readonly view: "form";
      readonly command: CommandKey;
      readonly typed?: TypeForm;
      readonly invalid?: TypeInvalid;
      readonly problem?: TypeProblem;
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

export type CreateFormState = Extract<CreateState, { view: "form" }>;

export type CreateOutcome =
  | { readonly ended: true }
  | { readonly ended: false; readonly created: string }
  | { readonly ended: false; readonly state: CreateState };

/** The creation's state as the browser sent it back: its key and its doubt; anything else is a new
 * form with a new key. The page makes the first, so a form pressed before the page's scripts run,
 * or sent twice, carries one key (T54). */
export function createStateOf(value: unknown): CreateFormState {
  if (typeof value === "object" && value !== null && (value as { view?: unknown }).view === "form") {
    const record = value as Record<string, unknown>;
    const command = commandOf(record["command"]);
    if (command !== null) return { view: "form", command, ...unansweredOf(record["unanswered"]) };
  }
  return { view: "form", command: { key: randomUUID(), sentFor: null } };
}

/** Creates the type the form describes, or says what it lacks. */
export async function createType(
  from: CreateFormState,
  typed: TypeForm,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
): Promise<CreateOutcome> {
  const kept = { view: "form" as const, command: from.command, typed, ...unansweredOf(from.unanswered) };
  const verdict = checkedType(typed);
  if ("invalid" in verdict) return { ended: false, state: { ...kept, invalid: verdict.invalid } };
  const body = createBody(verdict.checked);
  const digest = await digestOf(body);
  if (from.unanswered !== undefined && from.command.sentFor !== null && from.command.sentFor !== digest) {
    return { ended: false, state: { ...kept, problem: { kind: "doubtChanged" } } };
  }
  const command = await keyFor(from.command, digest, press);
  const result = await call<StudioShopTypeBody>("createShopType", {
    method: "post",
    path: "/v1/studio/shop-types",
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  if (result.ok) {
    const created = pickedShopType(result.data);
    if (created !== null) return { ended: false, created: created.id };
    // Created, but answered with what Studio won't read: kept in doubt, so a retry gets the same receipt.
    const still = unansweredAfter(from.unanswered, command.key, false, press);
    return {
      ended: false,
      state: { view: "form", command, typed, ...unansweredOf(still), problem: { kind: "unreachable" } },
    };
  }
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result), press);
  const doubt = unanswered === undefined ? {} : { unanswered };
  const form = (fields: Pick<CreateFormState, "invalid" | "problem">, next: CommandKey = command): CreateOutcome => ({
    ended: false,
    state: { view: "form", command: next, typed, ...doubt, ...fields },
  });
  if (result.kind === "unreachable") return form({ problem: { kind: "unreachable" } });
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
          ...uncertainIf(unanswered !== undefined),
        },
      };
    case "INVALID_REQUEST":
      if (result.error.param === "name") return form({ invalid: { name: "taken" } });
      if (result.error.param === "category_ids") return form({ invalid: { categories: "refused" } });
      if (result.error.param === "family_ids") return form({ invalid: { families: "refused" } });
      return form({ problem: { kind: "refused", reference: result.error.request_id } });
    case "IDEMPOTENCY_MISMATCH":
      return form(
        { problem: { kind: "refused", reference: result.error.request_id } },
        { key: randomUUID(), sentFor: null },
      );
    default:
      return form({ problem: { kind: "refused", reference: result.error.request_id } });
  }
}
