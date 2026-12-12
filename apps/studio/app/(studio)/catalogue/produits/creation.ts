// S02's new entries, on Studio's server (cat §2.1, §2.2; FQ53; T54, T64): a family in a category, and
// a variant in a family ("Ajouter une variante", "Créer une autre entrée"). The server action
// (./creation-actions.ts) runs it for the forms of ./nouvelle-famille and ./nouvelle-variante.
// - Studio reads the category's published schema (and, for a variant, the family) again itself, and
//   builds the body from what the form sent (src/entry-form.ts familyCreateBody, variantCreateBody).
// - The creation carries an Idempotency-Key, kept while the body is the same (src/command.ts
//   keyFor): a double press or a retry after a lost answer gets the first receipt, never a second
//   entry. While an attempt is in doubt, only the same body is sent again: another body would need
//   another key, and could create a second entry if the first went through, so Studio says to look
//   for it in the catalog first.
// - The answer is the new entry, a draft: the page opens it. INVALID_REQUEST marks the field it
//   names; NOT_FOUND and STATE_CONFLICT say the category or family no longer takes an entry;
//   FORBIDDEN shows the refused state without signing out; 401 ends the session.
import { randomUUID } from "node:crypto";

import { call, type CatalogEntryBody, type StudioCategoryListBody } from "../../../../src/api.ts";
import {
  commandOf,
  digestOf,
  keyFor,
  settlesDoubt,
  unansweredAfter,
  unansweredOf,
  type CommandKey,
} from "../../../../src/command.ts";
import { entryIdOf } from "../../../../src/entries.ts";
import {
  familyCreateBody,
  schemaOf,
  variantCreateBody,
  type FormValues,
  type InvalidFields,
} from "../../../../src/entry-form.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { fieldOf } from "./[id]/save.ts";

export type CreateOperation = "createCatalogFamily" | "createCatalogVariant";

/** What a new entry is made in: a family's category, or a variant's family. */
export type Parent =
  { readonly kind: "family"; readonly id: string } | { readonly kind: "variant"; readonly id: string };

/** Why a creation didn't go through, the form kept. */
export type CreateProblem =
  | { readonly kind: "unreachable" }
  | { readonly kind: "refused"; readonly reference: string }
  /** The category or family no longer takes a new entry (NOT_FOUND, STATE_CONFLICT). */
  | { readonly kind: "parentGone" }
  /** An attempt is in doubt and the form changed since: nothing sent. */
  | { readonly kind: "doubtChanged" };

export type CreateState =
  | {
      readonly view: "form";
      readonly command: CommandKey;
      readonly invalid?: InvalidFields;
      readonly problem?: CreateProblem;
      /** The key of an attempt that got no answer, "*" for several: it may have gone through. */
      readonly unanswered?: string;
    }
  | {
      readonly view: "refused";
      readonly operation: CreateOperation;
      readonly roles: readonly StudioRole[] | null;
      readonly reference: string;
    };

export type CreateOutcome =
  | { readonly ended: true }
  | { readonly ended: false; readonly created: string }
  | { readonly ended: false; readonly state: CreateState };

const stay = (state: CreateState): CreateOutcome => ({ ended: false, state });

/** The parent as the form sent it, checked. */
export function parentOf(kind: string, id: string): Parent | null {
  const checked = entryIdOf(id);
  if (checked === null) return null;
  return kind === "family" || kind === "variant" ? { kind, id: checked } : null;
}

/** The body for this parent, from the schema and family Studio read itself. */
async function bodyFor(
  parent: Parent,
  values: FormValues,
  token: string,
  mock: string | undefined,
): Promise<
  | { readonly body: object }
  | { readonly invalid: InvalidFields }
  | { readonly failed: Exclude<Awaited<ReturnType<typeof call>>, { ok: true }> }
> {
  const categories = await call<StudioCategoryListBody>("listStudioCategories", {
    method: "get",
    path: "/v1/studio/categories",
    token,
    mock,
  });
  if (!categories.ok) return { failed: categories };
  if (parent.kind === "family") {
    if (!categories.data.items.some((c) => c.id === parent.id)) return { invalid: { form: "missing" } };
    return familyCreateBody(parent.id, schemaOf(categories.data.items, parent.id), values);
  }
  const family = await call<CatalogEntryBody>("getStudioCatalogEntry", {
    method: "get",
    path: `/v1/studio/catalog-entries/${encodeURIComponent(parent.id)}`,
    token,
    mock,
  });
  if (!family.ok) return { failed: family };
  if (family.data.kind !== "family") return { invalid: { form: "missing" } };
  const stated = family.data.published ?? family.data.draft;
  return variantCreateBody(parent.id, schemaOf(categories.data.items, family.data.category_id), stated, values);
}

/** Creates the entry the form describes, or says what it lacks. */
export async function create(
  from: Extract<CreateState, { view: "form" }>,
  parent: Parent,
  values: FormValues,
  token: string,
  mock: string | undefined,
): Promise<CreateOutcome> {
  const operation: CreateOperation = parent.kind === "family" ? "createCatalogFamily" : "createCatalogVariant";
  const kept = { view: "form", command: from.command, ...unansweredOf(from.unanswered) } as const;
  const built = await bodyFor(parent, values, token, mock);
  if ("failed" in built) {
    if (built.failed.kind === "unreachable") return stay({ ...kept, problem: { kind: "unreachable" } });
    switch (built.failed.error.code) {
      case "UNAUTHENTICATED":
        return { ended: true };
      case "FORBIDDEN":
        return stay({
          view: "refused",
          operation,
          roles: await viewerRoles(),
          reference: built.failed.error.request_id,
        });
      case "NOT_FOUND":
        return stay({ ...kept, problem: { kind: "parentGone" } });
      default:
        return stay({ ...kept, problem: { kind: "refused", reference: built.failed.error.request_id } });
    }
  }
  if ("invalid" in built) {
    return built.invalid["form"] === undefined
      ? stay({ ...kept, invalid: built.invalid })
      : stay({ ...kept, problem: { kind: "parentGone" } });
  }
  const digest = await digestOf(built.body);
  if (from.unanswered !== undefined && from.command.sentFor !== null && from.command.sentFor !== digest) {
    return stay({ ...kept, problem: { kind: "doubtChanged" } });
  }
  const command = keyFor(from.command, digest, randomUUID);
  const result = await call<CatalogEntryBody>(operation, {
    method: "post",
    path: parent.kind === "family" ? "/v1/studio/catalog-families" : "/v1/studio/catalog-variants",
    body: built.body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  if (result.ok) {
    const id = entryIdOf(result.data.id);
    if (id !== null) return { ended: false, created: id };
    // Created, but with an id Studio wouldn't open: kept in doubt, so a retry gets the same receipt.
    const unanswered = unansweredAfter(from.unanswered, command.key, false);
    return stay({ view: "form", command, ...unansweredOf(unanswered), problem: { kind: "unreachable" } });
  }
  const unanswered = unansweredAfter(
    from.unanswered,
    command.key,
    result.kind === "error" && settlesDoubt(result.error.code),
  );
  const doubt = unanswered === undefined ? {} : { unanswered };
  if (result.kind === "unreachable") return stay({ view: "form", command, ...doubt, problem: { kind: "unreachable" } });
  switch (result.error.code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return stay({ view: "refused", operation, roles: await viewerRoles(), reference: result.error.request_id });
    case "INVALID_REQUEST": {
      const field = fieldOf(result.error.param);
      if (field === "family_id" || field === "category_id") {
        return stay({ view: "form", command, ...doubt, problem: { kind: "parentGone" } });
      }
      return stay({ view: "form", command, ...doubt, invalid: { [field]: "format" } });
    }
    case "NOT_FOUND":
    case "STATE_CONFLICT":
      return stay({ view: "form", command, ...doubt, problem: { kind: "parentGone" } });
    case "IDEMPOTENCY_MISMATCH":
      return stay({
        view: "form",
        command: { key: randomUUID(), sentFor: null },
        ...doubt,
        problem: { kind: "refused", reference: result.error.request_id },
      });
    default:
      return stay({
        view: "form",
        command,
        ...doubt,
        problem: { kind: "refused", reference: result.error.request_id },
      });
  }
}

/** The creation's state as the browser sent it back: its key and its doubt; anything else is a new
 * form with a new key. */
export function createStateOf(value: unknown): Extract<CreateState, { view: "form" }> {
  if (typeof value === "object" && value !== null && (value as { view?: unknown }).view === "form") {
    const record = value as Record<string, unknown>;
    const command = commandOf(record["command"]);
    if (command !== null) return { view: "form", command, ...unansweredOf(record["unanswered"]) };
  }
  return { view: "form", command: { key: randomUUID(), sentFor: null } };
}
