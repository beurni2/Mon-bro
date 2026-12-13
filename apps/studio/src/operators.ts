// What Studio keeps of a Studio operator (T9): the name alone. The contract's answers name the operator
// behind a change (its Operator: the account's id and its name, for the audit trail) in the fields
// below. Studio shows the name, never the id, so src/api.ts call() takes every operator down to its
// name before a page, a server action or the browser sees the answer, as src/photos.ts and
// src/cases.ts already did for theirs: an operator's account id never reaches a page's HTML, its React
// payload or a server action's answer. A field of the same name that isn't an operator (a support
// case event's `by: "buyer"`) is kept as it is. src/operators.test.ts tests this.

/** The answers' fields that hold an operator (the contract's Operator). */
export const OPERATOR_FIELDS: ReadonlySet<string> = new Set([
  "assignee",
  "by",
  "decided_by",
  "opened_by",
  "published_by",
  "saved_by",
  "uploaded_by",
]);
type OperatorField = "assignee" | "by" | "decided_by" | "opened_by" | "published_by" | "saved_by" | "uploaded_by";

/** An operator as Studio keeps it: the name, when the account has one; never the account's id. */
export interface OperatorName {
  readonly display_name?: string;
  readonly user_id?: never;
}

type Field<V> = V extends { readonly user_id: string } ? OperatorName : Named<V>;

/** An answer as Studio keeps it (call() in src/api.ts): each operator in it taken down to its name. */
export type Named<T> = T extends readonly (infer U)[]
  ? Named<U>[]
  : T extends object
    ? { [K in keyof T]: K extends OperatorField ? Field<T[K]> : Named<T[K]> }
    : T;

function isOperator(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && "user_id" in value;
}

/** A parsed answer with each operator in it taken down to its name (`display_name`, when it has one):
 * the account's id, and anything else beside the name, is left out. */
export function withoutOperatorIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutOperatorIds);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, field]) => {
      if (!OPERATOR_FIELDS.has(key) || !isOperator(field)) return [key, withoutOperatorIds(field)];
      const name = field["display_name"];
      return [key, name === undefined ? {} : { display_name: name }];
    }),
  );
}
