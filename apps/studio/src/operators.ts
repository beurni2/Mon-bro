// What Studio keeps of a Studio operator in an answer (T9): the name alone. The contract's answers name
// the operator behind a change (its Operator: the account's id and its name, for the audit trail) in
// the fields below. Studio shows the name, never the id, so src/api.ts call() keeps nothing of what
// such a field holds but a name that is text (and, of who decided a change, that they had proposed it), before a page, a server action or the browser sees the
// answer, as src/photos.ts and src/cases.ts already did for theirs: no page's HTML, React payload or
// server action's answer can carry the id of an operator named behind a change. A field of the same
// name that isn't an object (S03's VerificationEvent `by: "merchant" | "studio"`) is kept as it is.
// S14 / Droits' list of operators (StudioStaffMember) is the operators themselves, not a change's
// author: each row keeps its `user_id` on Studio's server, and the page sends none of them on
// (app/(studio)/reglages/equipe/page.tsx). The smoke tests check every answer Studio sends for an
// operator's id (e2e/operator-ids.ts). src/operators.test.ts tests this.

const FIELDS = ["assignee", "by", "decided_by", "opened_by", "published_by", "saved_by", "uploaded_by"] as const;
type OperatorField = (typeof FIELDS)[number];

/** The answers' fields that hold an operator (the contract's Operator). */
export const OPERATOR_FIELDS: ReadonlySet<string> = new Set<string>(FIELDS);

/** An operator as Studio keeps it: the name, when the account has one; never the account's id. */
export interface OperatorName {
  readonly display_name?: string;
  /** Under `decided_by`: the same account as the change's own `by`, told by their ids before these are dropped. */
  readonly proposer?: true;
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

const idOf = (value: unknown): unknown =>
  typeof value === "object" && value !== null ? (value as Readonly<Record<string, unknown>>)["user_id"] : undefined;

/** A parsed answer with each operator in it taken down to its name. Where one person proposed a change and one decided it
 * (`by`, `decided_by`; FQ127), that they are the same stays, since nothing after this can tell. */
export function withoutOperatorIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutOperatorIds);
  if (typeof value !== "object" || value === null) return value;
  const { by, decided_by: decidedBy } = value as Readonly<Record<string, unknown>>;
  const own = typeof idOf(by) === "string" && idOf(by) === idOf(decidedBy);
  return Object.fromEntries(
    Object.entries(value).map(([key, field]) => [
      key,
      !OPERATOR_FIELDS.has(key)
        ? withoutOperatorIds(field)
        : own && key === "decided_by"
          ? { ...(nameOnly(field) as OperatorName), proposer: true }
          : nameOnly(field),
    ]),
  );
}
/** Whether a change was decided by whoever had proposed it. */
export const ownDecision = (decidedBy: unknown): boolean =>
  typeof decidedBy === "object" && decidedBy !== null && "proposer" in decidedBy && decidedBy.proposer === true;
