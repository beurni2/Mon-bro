// What Studio keeps of a Studio operator in an answer (T9): the name alone. The contract's answers name
// the operator behind a change (its Operator: the account's id and its name, for the audit trail) in
// the fields below. Studio shows the name, never the id, so src/api.ts call() keeps nothing of what
// such a field holds but a name that is text, before a page, a server action or the browser sees the
// answer, as src/photos.ts and src/cases.ts already did for theirs: no page's HTML, React payload or
// server action's answer can carry the id of an operator named behind a change. A field of the same
// name that isn't an object (S03's VerificationEvent `by: "merchant" | "studio"`) is kept as it is.
// S14 / Droits' list of operators (StudioStaffMember) is the operators themselves, not a change's
// author: each row keeps its `user_id` on Studio's server, and the page sends none of them on
// (app/(studio)/parametres/droits/page.tsx). The smoke tests check every answer Studio sends for an
// operator's id (e2e/operator-ids.ts). src/operators.test.ts tests this.

const FIELDS = ["assignee", "by", "decided_by", "opened_by", "published_by", "saved_by", "uploaded_by"] as const;
type OperatorField = (typeof FIELDS)[number];

/** The answers' fields that hold an operator (the contract's Operator). */
export const OPERATOR_FIELDS: ReadonlySet<string> = new Set<string>(FIELDS);

/** An operator as Studio keeps it: the name, when the account has one; never the account's id. */
export interface OperatorName {
  readonly display_name?: string;
  readonly user_id?: never;
}

type Field<V> = V extends readonly (infer U)[] ? Field<U>[] : V extends object ? OperatorName : V;

/** An answer as Studio keeps it (call() in src/api.ts): each operator in it taken down to its name. */
export type Named<T> = T extends readonly (infer U)[]
  ? Named<U>[]
  : T extends object
    ? { [K in keyof T]: K extends OperatorField ? Field<T[K]> : Named<T[K]> }
    : T;

/** What an operator field keeps: of an object, its `display_name` when it is text, and nothing else
 * (an id, or any field the contract may add beside the name); each item of an array the same way;
 * anything else as it is. */
function nameOnly(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(nameOnly);
  if (typeof value !== "object" || value === null) return value;
  const name = (value as Readonly<Record<string, unknown>>)["display_name"];
  return typeof name === "string" ? { display_name: name } : {};
}

/** A parsed answer with each operator in it taken down to its name. */
export function withoutOperatorIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutOperatorIds);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, field]) => [
      key,
      OPERATOR_FIELDS.has(key) ? nameOnly(field) : withoutOperatorIds(field),
    ]),
  );
}
