// S02 / Schémas de catégorie's editor, on Studio's server (F23; cat §3.1; T54, T64): the next version
// of a category's attribute schema saved as its draft. The server action (./actions.ts) runs it for
// the editor's form, which names the category, the version the editor was made against, and the
// attributes as typed (a JSON field).
// - Studio reads the category again itself, and checks the form against what its published version
//   fixes (src/schemas.ts draftBody): never against the browser's idea of it.
// - The save is a PUT with `If-Match` the version the editor was made against, and no key (the
//   contract's saveCategorySchemaDraft is versioned, not idempotent). A category that moved since
//   (another version than the form's) is not sent to: if its draft now says exactly what the form
//   says, the save is done (perhaps by the attempt in doubt); otherwise the editor shows it changed,
//   keeps the operator's form and lets them take the draft saved or keep their own.
// - A save that got no answer is in doubt; the next save reads the category first, as above. Any
//   answer of the API but VERSION_CONFLICT and a throttle (given before the version is read)
//   settles the doubt: a save that went through would have
//   moved the version, and the API checks `If-Match` before the schema's rules (the body's shape,
//   checked before it, Studio checks itself). VERSION_CONFLICT reads the category again: moved, it
//   is shown as above; at the form's version still, the answers disagree and nothing is claimed.
// - INVALID_REQUEST naming `attributes` is the schema refused, most likely a key an older published
//   version gave another meaning; NOT_FOUND, the category is gone (T7); FORBIDDEN shows the refused
//   state; 401 ends the session. A category holding a type Studio doesn't know is never saved.
import { call, type ApiResult } from "../../../../../../src/api.ts";
import { settlesDoubt, uncertainIf } from "../../../../../../src/command.ts";
import type { StudioRole } from "../../../../../../src/roles.ts";
import {
  categoryIdOf,
  draftBody,
  fixedOf,
  formsFrom,
  editedOf,
  pickedAttributes,
  pickedCategory,
  sameAttributes,
  type EditedCategory,
  type PickedCategory,
  type SchemaInvalidFields,
  type StudioCategory,
} from "../../../../../../src/schemas.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";

export type SaveProblem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string | null }
  /** A key an older published version gave another meaning (INVALID_REQUEST naming `attributes`). */
  | { readonly kind: "schemaRefused" }
  | { readonly kind: "gone" };

export type SaveState =
  | {
      readonly view: "form";
      readonly invalid?: SchemaInvalidFields;
      readonly problem?: SaveProblem;
      /** A save got no answer: it may have gone through. */
      readonly unanswered?: true;
      readonly unchanged?: true;
      /** The category as read again, when it moved since the editor was made: nothing was sent. */
      readonly changed?: EditedCategory;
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
  | { readonly ended: false; readonly saved: { readonly number: number } }
  | { readonly ended: false; readonly state: SaveState };

/** What the form names: the category, and the version its editor was made against. */
export interface SaveTarget {
  readonly categoryId: string;
  readonly version: number;
}

const POSITIVE = /^[1-9][0-9]{0,8}$/u;

export function saveTargetOf(category: string, version: string): SaveTarget | null {
  const categoryId = categoryIdOf(category);
  if (categoryId === null || !POSITIVE.test(version)) return null;
  return { categoryId, version: Number(version) };
}

/** Whether the state the browser sent back says a save is in doubt; nothing else is read from it. */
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

/** What a read or a save that failed leads to. */
async function failure(failed: Failed, doubt: boolean): Promise<SaveOutcome> {
  const unanswered = doubt ? { unanswered: true as const } : {};
  if (failed.kind === "unreachable") return stay({ view: "form", problem: { kind: "unreachable" }, ...unanswered });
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
      return stay({ view: "form", problem: { kind: "gone" }, ...unanswered });
    default:
      return stay({ view: "form", problem: { kind: "refused", reference: failed.error.request_id }, ...unanswered });
  }
}

/** The category moved since the editor was made: done if its draft says what the form says. */
function moved(category: PickedCategory, attributes: Parameters<typeof sameAttributes>[1], doubt: boolean) {
  if (category.draft !== null && sameAttributes(category.draft.attributes, attributes)) {
    return { ended: false, saved: { number: category.draft.number } } as const;
  }
  return stay({ view: "form", changed: editedOf(category), ...(doubt ? { unanswered: true as const } : {}) });
}

/** Saves the form's attributes as the category's draft. `doubt`: an earlier save got no answer. */
export async function saveDraft(
  target: SaveTarget,
  json: string,
  doubt: boolean,
  token: string,
  mock: string | undefined,
): Promise<SaveOutcome> {
  const unanswered = doubt ? { unanswered: true as const } : {};
  const forms = formsFrom(json);
  if (forms === null) return stay({ view: "form", problem: { kind: "refused", reference: null }, ...unanswered });
  const path = `/v1/studio/categories/${encodeURIComponent(target.categoryId)}`;
  const read = await call<StudioCategory>("getStudioCategory", { method: "get", path, token, mock });
  if (!read.ok) return failure(read, doubt);
  if (read.data.id !== target.categoryId) {
    return stay({ view: "form", problem: { kind: "refused", reference: null }, ...unanswered });
  }
  const category = pickedCategory(read.data);
  if (category === null) return stay({ view: "form", problem: { kind: "refused", reference: null }, ...unanswered });
  const built = draftBody(forms, fixedOf(category.published?.attributes ?? null));
  if ("invalid" in built) return stay({ view: "form", invalid: built.invalid, ...unanswered });
  const { attributes } = built.body;
  if (category.version !== target.version) return moved(category, attributes, doubt);
  const base = category.draft ?? category.published;
  if (base !== null && sameAttributes(base.attributes, attributes)) {
    return stay({ view: "form", unchanged: true });
  }

  const result = await call<StudioCategory>("saveCategorySchemaDraft", {
    method: "put",
    path: `${path}/schema-draft`,
    body: built.body,
    token,
    ifMatch: target.version,
    mock,
  });
  if (result.ok) {
    const draft = result.data.draft_schema;
    const saved = draft === undefined ? null : pickedAttributes(draft.attributes);
    if (
      result.data.id === target.categoryId &&
      draft !== undefined &&
      saved !== null &&
      sameAttributes(saved, attributes)
    ) {
      return { ended: false, saved: { number: draft.number } };
    }
    // Not the answer to this save: kept in doubt, so the next save reads the category first.
    return stay({ view: "form", problem: { kind: "unreachable" }, unanswered: true });
  }
  if (result.kind === "unreachable") return stay({ view: "form", problem: { kind: "unreachable" }, unanswered: true });
  switch (result.error.code) {
    case "VERSION_CONFLICT": {
      const again = await call<StudioCategory>("getStudioCategory", { method: "get", path, token, mock });
      if (!again.ok) return failure(again, doubt);
      const current = again.data.id === target.categoryId ? pickedCategory(again.data) : null;
      if (current === null) return stay({ view: "form", problem: { kind: "refused", reference: null }, ...unanswered });
      // Still at the form's version: nothing of this save, or of one in doubt, went through.
      if (current.version === target.version) {
        return stay({ view: "form", problem: { kind: "refused", reference: result.error.request_id } });
      }
      return moved(current, attributes, doubt);
    }
    case "INVALID_REQUEST":
      return stay({
        view: "form",
        problem:
          result.error.param === "attributes"
            ? { kind: "schemaRefused" }
            : { kind: "refused", reference: result.error.request_id },
      });
    default:
      // Any other answer settles the doubt (the version hadn't moved), but one the API gives before it
      // reads the version, such as a throttle (src/command.ts settlesDoubt).
      return failure(result, doubt && !settlesDoubt(result.error.code));
  }
}
