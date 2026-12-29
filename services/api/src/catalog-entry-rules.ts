// What a catalog entry's version may hold, and what a later version may change (cat §2.2, §8.2,
// §11.2; T64; CAT-07; the contract's CatalogFamilyCreate, CatalogVariantCreate and
// CatalogVersionChange; docs/plans/stage-2-catalog.md part 2). Pure functions: the handlers in
// ./catalog-entries.ts read the rows and the schema version, and these decide.
//   - The attributes an entry states follow the category's schema version it names: each key once
//     and in that version, of its type, a choice's value one of its choices.
//   - A variant is exact, with a brand, and a model when the goods have one; or generic, with neither
//     (FQ53, FQ158). Without a model, it states every attribute the schema requires. Checked until its
//     first publication, after which neither may change.
//   - After the first publication, a stated attribute's value, the brand, model, grade, pack (its
//     count and its size in base units: the container's name, as in Stage 1's equivalence key, may),
//     `generic`, an allowed condition, a family's stated attributes and its required keys never
//     change: a different model, pack or specification is a new entry. The title, aliases, the image,
//     a barcode, a variant's newly stated attribute and a newly allowed condition may (cat §8.2: a
//     television's Wi-Fi, once verified). A family states no new attribute once published: it would
//     narrow what its published variants and the requests naming it already mean.

import type { Attribute } from "./category-schema.ts";
import { baseSize, decimalText, fold } from "./catalog-text.ts";

/** An attribute's value as an entry states it (the contract's AttributeValueInput). */
export type ValueInput =
  | { readonly type: "choice"; readonly key: string; readonly value: string }
  | { readonly type: "number"; readonly key: string; readonly value: number }
  | { readonly type: "boolean"; readonly key: string; readonly value: boolean };

export interface PackFacts {
  readonly count: number;
  readonly container?: string;
  readonly size?: { readonly value: number; readonly unit: "g" | "kg" | "ml" | "l" };
}

export type Condition = "new" | "used";

/** A version's content, as saved (the contract's StudioCatalogVersion, before its labels). */
export interface Content {
  readonly title: string;
  readonly brand?: string;
  readonly model?: string;
  readonly grade?: string;
  readonly gtin?: string;
  readonly generic?: boolean;
  readonly pack?: PackFacts;
  readonly attributes: readonly ValueInput[];
  readonly required_attribute_keys?: readonly string[];
  readonly conditions?: readonly Condition[];
  readonly aliases: readonly string[];
  /** The main image it names, and those after it in order (ADR-084): one to five in all. */
  readonly image?: { readonly id: string; readonly kind: "exact" | "representative" };
  readonly more_image_ids?: readonly string[];
  readonly placeholder: boolean;
  readonly ready_for_review: boolean;
}

/** Whether each value names a key of the schema version once, with its type and, for a choice, one of its values. */
export function attributesFit(values: readonly ValueInput[], schema: readonly Attribute[]): boolean {
  const byKey = new Map(schema.map((attribute) => [attribute.key, attribute]));
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value.key)) return false;
    seen.add(value.key);
    const attribute = byKey.get(value.key);
    if (attribute?.type !== value.type) return false;
    if (attribute.type === "choice" && !attribute.choices.some((choice) => choice.value === value.value)) return false;
    if (value.type === "number" && !Number.isFinite(value.value)) return false;
  }
  return true;
}

/** Whether each of a family's required keys is a key of the schema version. */
export function requiredKeysFit(keys: readonly string[], schema: readonly Attribute[]): boolean {
  const known = new Set(schema.map((attribute) => attribute.key));
  return keys.every((key) => known.has(key));
}

/** Whether the values state every attribute the schema version requires. */
export function requiredStated(values: readonly ValueInput[], schema: readonly Attribute[]): boolean {
  const stated = new Set(values.map((value) => value.key));
  return schema.every((attribute) => !attribute.required || stated.has(attribute.key));
}

/**
 * Whether a variant says which goods it is: by its model, or else by every attribute the schema version
 * requires, a soap or sugar sold under its brand alone as well as a generic entry (FQ53, FQ158).
 */
export function identified(content: Content, schema: readonly Attribute[]): boolean {
  return content.model !== undefined || requiredStated(content.attributes, schema);
}

/** Text with no letter or digit in it ("—") names nothing: search and the duplicates would read it as none. */
const says = (text: string | undefined): boolean => text !== undefined && fold(text) !== "";

/**
 * FQ53 and FQ158 for a variant before its first publication: the field to name when it's neither exact
 * (a brand, with or without a model) nor generic (neither), or null.
 */
export function kindProblem(content: Content): "brand" | "model" | null {
  if (content.generic === true) {
    if (content.brand !== undefined) return "brand";
    if (content.model !== undefined) return "model";
    return null;
  }
  if (!says(content.brand)) return "brand";
  return content.model !== undefined && !says(content.model) ? "model" : null;
}

/** One pack as the contract's PackSize compares them: its count and its size in base units (0,75 l is 750 ml). */
export function samePack(a: PackFacts | undefined, b: PackFacts | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (a.count !== b.count) return false;
  if (a.size === undefined || b.size === undefined) return a.size === b.size;
  return baseSize(a.size) === baseSize(b.size);
}

/** One attribute's value, stated the same: its type and its value. */
export function sameValue(a: ValueInput, b: ValueInput): boolean {
  return a.type === b.type && a.value === b.value;
}

/**
 * The field a version made after the first publication may not change, comparing it with the latest
 * published version, or null when it changes only what a version may (the contract's
 * CatalogVersionChange: MATERIAL_CHANGE names that field).
 */
export function materialChange(kind: "family" | "variant", published: Content, next: Content): string | null {
  const nextValues = new Map(next.attributes.map((value) => [value.key, value]));
  for (const value of published.attributes) {
    const kept = nextValues.get(value.key);
    if (kept === undefined || !sameValue(value, kept)) return "attributes";
  }
  if (kind === "family" && next.attributes.length !== published.attributes.length) return "attributes";
  for (const field of ["brand", "model", "grade"] as const) {
    if (published[field] !== next[field]) return field;
  }
  if (published.generic !== next.generic) return "generic";
  if (!samePack(published.pack, next.pack)) return "pack";
  if (published.conditions !== undefined) {
    const allowed = new Set(next.conditions ?? []);
    if (!published.conditions.every((condition) => allowed.has(condition))) return "conditions";
  }
  const before = [...(published.required_attribute_keys ?? [])].sort();
  const after = [...(next.required_attribute_keys ?? [])].sort();
  if (before.length !== after.length || before.some((key, at) => key !== after[at])) return "required_attribute_keys";
  return null;
}

const NARROW = "\u202f";

/** A number as French writes it: "43", "0,75", "1 000" (a narrow no-break space between thousands). */
export function frenchNumber(value: number): string {
  const negative = value < 0;
  const [whole = "", fraction = ""] = decimalText(Math.abs(value)).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/gu, NARROW);
  return `${negative ? "-" : ""}${grouped}${fraction === "" ? "" : `,${fraction}`}`;
}

/** How a value reads on a card ("43 pouces", "Oui", "Full HD"), from the schema version's attribute. */
export function valueDisplay(attribute: Attribute, value: ValueInput): string {
  if (attribute.type === "choice" && value.type === "choice") {
    const choice = attribute.choices.find((each) => each.value === value.value);
    if (choice === undefined) throw new Error("catalog-entry-rules: a value outside its choices");
    return choice.label;
  }
  if (attribute.type === "number" && value.type === "number") {
    const amount = frenchNumber(value.value);
    return attribute.unit === undefined ? amount : `${amount} ${attribute.unit}`;
  }
  if (attribute.type === "boolean" && value.type === "boolean") return value.value ? "Oui" : "Non";
  throw new Error("catalog-entry-rules: a value of another type than its attribute");
}
