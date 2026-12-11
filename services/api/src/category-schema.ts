// A category schema's draft, checked before it's saved (cat §3.1; the contract's CategorySchemaDraft
// and saveCategorySchemaDraft; docs/plans/stage-2-catalog.md part 1). The contract's validation has
// already given each attribute its shape (a choice with at least two choices, a number with an
// optional unit, a yes-or-no); this adds what a schema means across its versions:
//   - every key once, and every choice's value once within its attribute;
//   - a key any published version of the category holds keeps its type, its unit (for a number) and
//     every value its choices ever had, so an entry or a request that followed an older version still
//     means what it said ("a different meaning is a new key"). A key may be left out of a later
//     version, and comes back only with its first meaning. Labels, `required`, `on_card`, the
//     comparison and new choices may change.

/** One attribute as the contract writes it (CatalogAttribute), in a draft or a published version. */
export type Attribute =
  | {
      readonly type: "choice";
      readonly key: string;
      readonly label: string;
      readonly required: boolean;
      readonly on_card: boolean;
      readonly comparison: "equal";
      readonly choices: readonly { readonly value: string; readonly label: string }[];
    }
  | {
      readonly type: "number";
      readonly key: string;
      readonly label: string;
      readonly required: boolean;
      readonly on_card: boolean;
      readonly comparison: "equal" | "at_least" | "at_most";
      readonly unit?: string;
    }
  | {
      readonly type: "boolean";
      readonly key: string;
      readonly label: string;
      readonly required: boolean;
      readonly on_card: boolean;
      readonly comparison: "equal";
    };

/** What the published versions fixed about one key: its type, its unit, and every choice's value. */
export interface Fixed {
  readonly type: Attribute["type"];
  readonly unit: string | null;
  readonly values: ReadonlySet<string>;
}

const unitOf = (attribute: Attribute): string | null => (attribute.type === "number" ? (attribute.unit ?? null) : null);

/**
 * What a category's published versions fixed, key by key, from the oldest version to the newest. A
 * key whose type or unit two versions disagree on can't arise (each save is checked against the
 * versions before it), so the first version's stand; the values are every version's together.
 */
export function fixedBy(published: readonly (readonly Attribute[])[]): ReadonlyMap<string, Fixed> {
  const fixed = new Map<string, { type: Attribute["type"]; unit: string | null; values: Set<string> }>();
  for (const attributes of published) {
    for (const attribute of attributes) {
      const known = fixed.get(attribute.key) ?? { type: attribute.type, unit: unitOf(attribute), values: new Set() };
      if (attribute.type === "choice") for (const choice of attribute.choices) known.values.add(choice.value);
      fixed.set(attribute.key, known);
    }
  }
  return fixed;
}

/** Whether `draft` may be saved after the published versions that fixed `fixed`. */
export function draftAllowed(draft: readonly Attribute[], fixed: ReadonlyMap<string, Fixed>): boolean {
  const keys = new Set<string>();
  for (const attribute of draft) {
    if (keys.has(attribute.key)) return false;
    keys.add(attribute.key);
    const values = attribute.type === "choice" ? attribute.choices.map((choice) => choice.value) : [];
    if (new Set(values).size !== values.length) return false;
    const before = fixed.get(attribute.key);
    if (before === undefined) continue;
    if (before.type !== attribute.type || before.unit !== unitOf(attribute)) return false;
    for (const value of before.values) if (!values.includes(value)) return false;
  }
  return true;
}
