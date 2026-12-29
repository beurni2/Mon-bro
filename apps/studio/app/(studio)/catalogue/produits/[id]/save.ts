// S02's editor, on Studio's server (F17, F18; cat §2.3, §8.2, §11.2; T54, T64): saving the entry's
// next version as its draft. The server action (./actions.ts) runs it for the editor's form.
// - Studio reads the entry and its category's schema again itself, and builds the body from what the
//   form sent and what it read (src/entry-form.ts changeBody): only the fields changed, nothing the
//   published version fixes, nothing the contract can't empty, a field the form didn't show kept, a
//   variant's family values as the family states them (read too). An entry archived since is said
//   as such; one that moved since the page read it (another version than the form's) is the
//   conflict at once, nothing sent, the form kept.
// - The save is a PUT with `If-Match` the version the page read, and no key (the contract's
//   saveCatalogVersion is versioned, not idempotent): a retry after a lost answer meets
//   VERSION_CONFLICT if the first went through, which then says the change may be the operator's own.
// - MATERIAL_CHANGE and INVALID_REQUEST mark the field they name; VERSION_CONFLICT reads the entry
//   again with the form kept; STATE_CONFLICT says it was archived meanwhile; NOT_FOUND reads it
//   again (T7); FORBIDDEN shows the refused state without signing out, and says an earlier save in
//   doubt may have been recorded.
import { call, type CatalogEntryBody, type StudioCategoryListBody } from "../../../../../src/api.ts";
import { uncertainIf } from "../../../../../src/command.ts";
import {
  changeBody,
  inputsOf,
  schemaOf,
  type AttributeInput,
  type FormValues,
  type InvalidFields,
} from "../../../../../src/entry-form.ts";
import { refused, reread, stay, type EntryState, type StepOutcome, type Target } from "./steps.ts";

/** The editor's field a refusal names (`param`), as the form names it. The contract names a field
 * inside an object by its dotted path (`pack.size.value`) and one inside a list by the list's name. */
export function fieldOf(param: string | undefined): string {
  if (param === undefined) return "form";
  const [head = "", sub] = param.split(".");
  switch (head) {
    case "pack":
      return sub === "size" ? "pack_size" : sub === "container" ? "pack_container" : "pack_count";
    case "required_attribute_keys":
      return "required";
    default:
      return head;
  }
}

/** Saves the form's changes as the entry's draft. `doubt`: an earlier save got no answer. */
export async function save(
  target: Target,
  values: FormValues,
  doubt: boolean,
  token: string,
  mock: string | undefined,
): Promise<StepOutcome> {
  const path = `/v1/studio/catalog-entries/${encodeURIComponent(target.id)}`;
  const [read, categories] = await Promise.all([
    call<CatalogEntryBody>("getStudioCatalogEntry", { method: "get", path, token, mock }),
    call<StudioCategoryListBody>("listStudioCategories", { method: "get", path: "/v1/studio/categories", token, mock }),
  ]);
  const inDoubt = doubt ? { saveDoubt: true as const, saving: true as const } : { saving: true as const };
  const uncertain = doubt ? { uncertain: true as const, saving: true as const } : { saving: true as const };
  if (!read.ok || !categories.ok) {
    const failed = !read.ok ? read : categories.ok ? null : categories;
    if (failed === null || failed.kind === "unreachable") {
      return stay({ view: "entry", problem: { kind: "unreachable" }, ...inDoubt });
    }
    switch (failed.error.code) {
      case "UNAUTHENTICATED":
        return { ended: true };
      case "FORBIDDEN":
        return refused("saveCatalogVersion", failed.error.request_id, uncertainIf(doubt));
      case "NOT_FOUND":
        return reread({ view: "entry", problem: { kind: "gone" }, ...uncertain });
      default:
        return stay({ view: "entry", problem: { kind: "refused", reference: failed.error.request_id }, ...inDoubt });
    }
  }
  const entry = read.data;
  if (entry.id !== target.id) return stay({ view: "entry", problem: { kind: "refused", reference: null }, ...inDoubt });
  // Archived since the page read it (which moves its version too): said as such.
  if (entry.state === "archived") return reread({ view: "entry", notice: "archived", ...uncertain });
  // Moved since the page read it: the form was made against another version.
  if (entry.version !== target.version) return reread({ view: "entry", notice: "changed", ...uncertain });
  // A variant states its family's values, as Studio reads them itself.
  let family: readonly AttributeInput[] = [];
  if (entry.kind === "variant" && entry.family !== undefined) {
    const parent = await call<CatalogEntryBody>("getStudioCatalogEntry", {
      method: "get",
      path: `/v1/studio/catalog-entries/${encodeURIComponent(entry.family.id)}`,
      token,
      mock,
    });
    if (!parent.ok) {
      if (parent.kind === "error" && parent.error.code === "UNAUTHENTICATED") return { ended: true };
      if (parent.kind === "error" && parent.error.code === "FORBIDDEN") {
        return refused("saveCatalogVersion", parent.error.request_id, uncertainIf(doubt));
      }
      return stay({ view: "entry", problem: { kind: "unreachable" }, ...inDoubt });
    }
    if (parent.data.kind !== "family") return stay({ view: "entry", problem: { kind: "unreachable" }, ...inDoubt });
    const stated = parent.data.published ?? parent.data.draft;
    family = stated === undefined ? [] : inputsOf(stated);
  }
  const built = changeBody(entry, schemaOf(categories.data.items, entry.category_id), values, family);
  if ("invalid" in built) {
    // What its category requires since the page read it, or its general product no longer says, has no field there yet.
    const unseen = Object.entries(built.invalid).some(
      ([name, why]) =>
        why === "missing" && name.startsWith("attribute_") && !Object.hasOwn(values.attributes, name.slice(10)),
    );
    return (unseen ? reread : stay)({ view: "entry", invalid: built.invalid, ...inDoubt });
  }
  if ("unchanged" in built) return stay({ view: "entry", unchanged: true, ...inDoubt });

  const result = await call<CatalogEntryBody>("saveCatalogVersion", {
    method: "put",
    path: `${path}/draft`,
    body: built.body,
    token,
    ifMatch: target.version,
    mock,
  });
  if (result.ok) {
    const number = result.data.draft?.number ?? result.data.published?.number ?? 1;
    return reread({ view: "entry", saved: { number, version: result.data.version } });
  }
  if (result.kind === "unreachable")
    return stay({ view: "entry", problem: { kind: "unsaved" }, saveDoubt: true, saving: true });
  const marked = (why: InvalidFields[string]): EntryState => ({
    view: "entry",
    invalid: { [fieldOf(result.error.param)]: why },
    ...inDoubt,
  });
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return refused("saveCatalogVersion", result.error.request_id, uncertainIf(doubt));
    case "NOT_FOUND":
      return reread({ view: "entry", problem: { kind: "gone" }, ...uncertain });
    case "VERSION_CONFLICT":
      return reread({ view: "entry", notice: "changed", ...uncertain });
    case "STATE_CONFLICT":
      return reread({ view: "entry", notice: "archived", ...uncertain });
    case "MATERIAL_CHANGE":
      return stay(marked("fixed"));
    case "INVALID_REQUEST":
      return stay(marked("format"));
    default:
      return stay({ view: "entry", problem: { kind: "refused", reference: result.error.request_id }, ...inDoubt });
  }
}
