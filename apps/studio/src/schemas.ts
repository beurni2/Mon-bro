// S02 / Schémas de catégorie (handoff 3's F23; cat §3.1; T9, T64): a category's attribute schema, in
// versions. What Studio reads (the contract's StudioCategory) is picked field by field before it
// reaches a page; the tree is built from the API's order (parents before children, then by name);
// the editor's form is checked and turned into the contract's CategorySchemaDraft here, on Studio's
// server, so what the browser sends is only what the operator typed.
// What a published version fixes for a key is the api lane's rule (services/api/src/category-schema.ts):
// its type, its unit for a number, and every value its choices had. Studio knows only the latest
// published version, so the API still refuses a key an older version gave another meaning, naming
// `attributes`. src/schemas.test.ts tests this module.
import type { StudioCategoryListBody } from "./api.ts";
import { t } from "./strings.ts";

export type StudioCategory = StudioCategoryListBody["items"][number];
export type SchemaVersion = NonNullable<StudioCategory["schema"]>;
export type Attribute = SchemaVersion["attributes"][number];
export type AttributeType = Attribute["type"];
export type Comparison = "equal" | "at_least" | "at_most";

/** The contract's bounds (CategorySchemaDraft, CatalogAttributeInput, StudioCategoryCreate). */
export const ATTRIBUTES_MAX = 40;
export const CHOICES_MIN = 2;
export const CHOICES_MAX = 50;
export const LABEL_MAX = 60;
export const UNIT_MAX = 16;
export const NAME_MAX = 60;
/** A category is at most three deep, so a parent at most two (StudioCategory.depth). */
export const PARENT_DEPTH_MAX = 2;
const KEY_MAX = 40;

const KEY = /^[a-z][a-z0-9_]{0,39}$/u;
const ID = /^[A-Za-z0-9_-]{1,64}$/u;
// The contract's displayText refuses these anywhere in a line, and the invisible ones at its ends.
// eslint-disable-next-line no-control-regex -- the control characters are what this refuses.
const NOT_IN_A_LINE = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;
const INVISIBLE_END =
  /^[\u00ad\u115f\u1160\u180e\u200b-\u200d\u2060-\u2064\u2800\u3164\uffa0]|[\u00ad\u115f\u1160\u180e\u200b-\u200d\u2060-\u2064\u2800\u3164\uffa0]$/u;

/** A category's id as a page's address or a form names it, or null. */
export function categoryIdOf(value: unknown): string | null {
  return typeof value === "string" && ID.test(value) ? value : null;
}

// What reaches the browser (T9): each field a page shows, picked; never the operators.

export interface PickedChoice {
  readonly value: string;
  readonly label: string;
}

export type PickedAttribute =
  | {
      readonly type: "choice";
      readonly key: string;
      readonly label: string;
      readonly required: boolean;
      readonly on_card: boolean;
      readonly comparison: "equal";
      readonly choices: readonly PickedChoice[];
    }
  | {
      readonly type: "number";
      readonly key: string;
      readonly label: string;
      readonly required: boolean;
      readonly on_card: boolean;
      readonly comparison: Comparison;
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

export interface PickedVersion {
  readonly number: number;
  readonly attributes: readonly PickedAttribute[];
  /** When it was published, for the published version; when it was last saved, for the draft. */
  readonly at: string;
}

export interface PickedCategory {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly depth: number;
  readonly entries: number;
  readonly version: number;
  readonly published: PickedVersion | null;
  readonly draft: PickedVersion | null;
}

/** An attribute as the contract's types give it: TypeBox's tagged union doesn't tell its members
 * apart by type, so each field is read for what it is. */
interface LooseAttribute {
  readonly type: string;
  readonly key: string;
  readonly label: string;
  readonly required: boolean;
  readonly on_card: boolean;
  readonly comparison: string;
  readonly unit?: string;
  readonly choices?: readonly { readonly value: string; readonly label: string }[];
}

/** One attribute, as the contract writes it, with only the fields the schema's pages show; null for a
 * type Studio doesn't know, which it must never rewrite as another. */
export function pickedAttribute(attribute: Attribute | PickedAttribute): PickedAttribute | null {
  const loose = attribute as LooseAttribute;
  const shared = { key: loose.key, label: loose.label, required: loose.required, on_card: loose.on_card };
  switch (loose.type) {
    case "choice":
      return {
        type: "choice",
        ...shared,
        comparison: "equal",
        choices: (loose.choices ?? []).map((choice) => ({ value: choice.value, label: choice.label })),
      };
    case "number":
      return {
        type: "number",
        ...shared,
        comparison: loose.comparison === "at_least" || loose.comparison === "at_most" ? loose.comparison : "equal",
        ...(loose.unit === undefined ? {} : { unit: loose.unit }),
      };
    case "boolean":
      return { type: "boolean", ...shared, comparison: "equal" };
    default:
      return null;
  }
}

/** Every attribute picked, or null if one has a type Studio doesn't know. */
export function pickedAttributes(
  attributes: readonly (Attribute | PickedAttribute)[],
): readonly PickedAttribute[] | null {
  const picked: PickedAttribute[] = [];
  for (const attribute of attributes) {
    const one = pickedAttribute(attribute);
    if (one === null) return null;
    picked.push(one);
  }
  return picked;
}

/** The category as the schema's pages show it; null if a version holds an attribute of a type Studio
 * doesn't know, so no page shows or saves it as something else. */
export function pickedCategory(category: StudioCategory): PickedCategory | null {
  const published = category.schema;
  const draft = category.draft_schema;
  const publishedAttributes = published === undefined ? [] : pickedAttributes(published.attributes);
  const draftAttributes = draft === undefined ? [] : pickedAttributes(draft.attributes);
  if (publishedAttributes === null || draftAttributes === null) return null;
  return {
    id: category.id,
    name: category.name,
    parentId: category.parent_id ?? null,
    depth: category.depth,
    entries: category.entries,
    version: category.version,
    published:
      published === undefined
        ? null
        : {
            number: published.number,
            attributes: publishedAttributes,
            at: published.published_at ?? published.saved_at,
          },
    draft: draft === undefined ? null : { number: draft.number, attributes: draftAttributes, at: draft.saved_at },
  };
}

/** What the draft's editor needs of a category, and no more (T9): its id and version, and its
 * versions' numbers and attributes, with the draft's time. */
export interface EditedCategory {
  readonly id: string;
  readonly version: number;
  readonly published: { readonly number: number; readonly attributes: readonly PickedAttribute[] } | null;
  readonly draft: {
    readonly number: number;
    readonly attributes: readonly PickedAttribute[];
    readonly at: string;
  } | null;
}

export function editedOf(category: PickedCategory): EditedCategory {
  const { published, draft } = category;
  return {
    id: category.id,
    version: category.version,
    published: published === null ? null : { number: published.number, attributes: published.attributes },
    draft: draft === null ? null : { number: draft.number, attributes: draft.attributes, at: draft.at },
  };
}

// The tree.

export interface TreeNode {
  readonly id: string;
  readonly name: string;
  readonly draft: boolean;
  readonly entries: number;
  readonly children: readonly TreeNode[];
}

/** The categories as a tree, in the API's order (parents before children, then by name). A category
 * whose parent isn't listed stands at the top, so none is lost. */
export function treeOf(categories: readonly StudioCategory[]): readonly TreeNode[] {
  const known = new Set(categories.map((category) => category.id));
  const children = new Map<string, StudioCategory[]>();
  const roots: StudioCategory[] = [];
  for (const category of categories) {
    const parent = category.parent_id;
    if (parent === undefined || !known.has(parent) || parent === category.id) roots.push(category);
    else children.set(parent, [...(children.get(parent) ?? []), category]);
  }
  const seen = new Set<string>();
  const node = (category: StudioCategory): TreeNode => {
    seen.add(category.id);
    return {
      id: category.id,
      name: category.name,
      draft: category.draft_schema !== undefined,
      entries: category.entries,
      children: (children.get(category.id) ?? []).filter((child) => !seen.has(child.id)).map(node),
    };
  };
  return roots.map(node);
}

/** Each category with its path ("Électronique · Téléviseurs"), in the API's order. */
export function categoryChoices(
  categories: readonly StudioCategory[],
): readonly { readonly id: string; readonly path: string; readonly depth: number }[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  // At most three levels: a parent loop in the data stops there rather than going round.
  const pathOf = (category: StudioCategory, levels = 1): string => {
    const parent = category.parent_id === undefined ? undefined : byId.get(category.parent_id);
    return parent === undefined || levels >= 3 ? category.name : `${pathOf(parent, levels + 1)} · ${category.name}`;
  };
  return categories.map((category) => ({ id: category.id, path: pathOf(category), depth: category.depth }));
}

/** The categories a new one may go under: at most two deep, by their path. */
export function parentChoices(
  categories: readonly StudioCategory[],
): readonly { readonly id: string; readonly path: string }[] {
  return categoryChoices(categories)
    .filter((choice) => choice.depth <= PARENT_DEPTH_MAX)
    .map(({ id, path }) => ({ id, path }));
}

// The words F23's table shows.

/** "Liste de choix", "Nombre · pouces", "Nombre" or "Oui / non". */
export function typeWords(attribute: PickedAttribute): string {
  if (attribute.type === "number") {
    return attribute.unit === undefined
      ? t("catalog.schemas.type.number")
      : t("catalog.schemas.type.numberUnit", { unit: attribute.unit });
  }
  return t(`catalog.schemas.type.${attribute.type}`);
}

/** "Oui · égalité", "Non · au moins". */
export function ruleWords(attribute: PickedAttribute): string {
  return t("catalog.schemas.rule", {
    required: t(attribute.required ? "catalog.schemas.required.yes" : "catalog.schemas.required.no"),
    comparison: t(`catalog.schemas.comparison.${attribute.comparison}`),
  });
}

/** A choice attribute's choices, "HD · Full HD · 4K"; null for another type. */
export function choicesLine(attribute: PickedAttribute): string | null {
  return attribute.type === "choice" ? attribute.choices.map((choice) => choice.label).join(" · ") : null;
}

// What a draft changes from the published version.

/** The draft's changes from the published version, one line each, in the draft's order, then what
 * it left out; null `before` for a schema never published. */
export function schemaChanges(
  before: readonly PickedAttribute[] | null,
  after: readonly PickedAttribute[],
): readonly string[] {
  if (before === null) return [t("catalog.schemas.change.first")];
  const old = new Map(before.map((attribute) => [attribute.key, attribute]));
  const kept = new Set(after.map((attribute) => attribute.key));
  const lines: string[] = [];
  for (const attribute of after) {
    const was = old.get(attribute.key);
    if (was === undefined) {
      lines.push(t("catalog.schemas.change.added", { label: attribute.label }));
      continue;
    }
    const what = differences(was, attribute);
    if (what.length > 0) {
      lines.push(t("catalog.schemas.change.changed", { label: attribute.label, what: what.join(", ") }));
    }
  }
  for (const attribute of before) {
    if (!kept.has(attribute.key)) lines.push(t("catalog.schemas.change.removed", { label: attribute.label }));
  }
  if (reordered(before, after)) lines.push(t("catalog.schemas.change.order"));
  return lines;
}

/** Whether the attributes both versions hold come in another order. */
function reordered(before: readonly PickedAttribute[], after: readonly PickedAttribute[]): boolean {
  const keys = (list: readonly PickedAttribute[]) => list.map((attribute) => attribute.key);
  const [old, now] = [new Set(keys(before)), new Set(keys(after))];
  const both = (list: readonly PickedAttribute[]) => keys(list).filter((key) => old.has(key) && now.has(key));
  return both(before).join("\n") !== both(after).join("\n");
}

/** A choice list's values and labels, compared whole; empty for another type. */
const choicesOf = (attribute: PickedAttribute) =>
  attribute.type === "choice" ? JSON.stringify(attribute.choices.map((c) => [c.value, c.label])) : "";

function differences(before: PickedAttribute, after: PickedAttribute): readonly string[] {
  const what: string[] = [];
  if (before.label !== after.label) what.push(t("catalog.schemas.what.label"));
  if (before.type !== after.type) what.push(t("catalog.schemas.what.type"));
  const unit = (attribute: PickedAttribute) => (attribute.type === "number" ? (attribute.unit ?? "") : "");
  if (unit(before) !== unit(after)) what.push(t("catalog.schemas.what.unit"));
  if (before.required !== after.required) what.push(t("catalog.schemas.what.required"));
  if (before.comparison !== after.comparison) what.push(t("catalog.schemas.what.comparison"));
  if (before.on_card !== after.on_card) what.push(t("catalog.schemas.what.onCard"));
  if (choicesOf(before) !== choicesOf(after)) what.push(t("catalog.schemas.what.choices"));
  return what;
}

/** One difference as a pair: what differs and on which attribute, then from what to what. */
export interface ChangePair {
  readonly term: string;
  readonly value: string;
}

/** What `after` changes in `before`, field by field, as F38 lists it ("Libellé · Wi-Fi", "Wi-Fi
 * intégré → Wi-Fi"): `after`'s attributes in their order, then what it left out, then the order. One
 * added under the label of another one says its key too, so the two don't read the same. */
export function schemaPairs(
  before: readonly PickedAttribute[],
  after: readonly PickedAttribute[],
): readonly ChangePair[] {
  const old = new Map(before.map((attribute) => [attribute.key, attribute]));
  const kept = new Set(after.map((attribute) => attribute.key));
  const all = [...before, ...after];
  const named = ({ key, label }: PickedAttribute) =>
    all.some((other) => other.label === label && other.key !== key)
      ? t("catalog.schemas.pair.term", { what: label, label: key })
      : label;
  const pairs: ChangePair[] = [];
  for (const attribute of after) {
    const was = old.get(attribute.key);
    if (was === undefined) pairs.push({ term: named(attribute), value: t("catalog.schemas.pair.added") });
    else pairs.push(...fieldPairs(was, attribute));
  }
  for (const attribute of before) {
    if (!kept.has(attribute.key)) pairs.push({ term: named(attribute), value: t("catalog.schemas.pair.removed") });
  }
  if (reordered(before, after)) {
    pairs.push({ term: t("catalog.schemas.pair.order"), value: t("catalog.schemas.pair.changed") });
  }
  return pairs;
}

/** "Liste de choix · HD · 4K": a type with everything it holds. */
function wholeType(attribute: PickedAttribute): string {
  return [typeWords(attribute), choicesLine(attribute)].filter((words) => words !== null).join(" · ");
}

function fieldPairs(before: PickedAttribute, after: PickedAttribute): readonly ChangePair[] {
  const pairs: ChangePair[] = [];
  const pair = (what: string, was: string, now: string) => {
    pairs.push({
      term: t("catalog.schemas.pair.term", { what, label: after.label }),
      // Two lists that read the same (a value or an order changed) are said changed, not shown twice.
      value:
        was === now ? t("catalog.schemas.pair.changed") : t("catalog.schemas.pair.fromTo", { before: was, after: now }),
    });
  };
  const yesNo = (on: boolean) => t(on ? "catalog.schemas.required.yes" : "catalog.schemas.required.no");
  if (before.label !== after.label) pair(t("catalog.schemas.label"), before.label, after.label);
  // The type with its unit, "Nombre · pouces", so a unit taken away needs no word for "none"; and,
  // when it became a list or no longer is one, with its choices.
  if (before.type !== after.type) pair(t("catalog.schemas.typeField"), wholeType(before), wholeType(after));
  else if (typeWords(before) !== typeWords(after)) {
    pair(t("catalog.schemas.typeField"), typeWords(before), typeWords(after));
  }
  if (before.required !== after.required) {
    pair(t("catalog.schemas.requiredField"), yesNo(before.required), yesNo(after.required));
  }
  if (before.comparison !== after.comparison) {
    pair(
      t("catalog.schemas.comparisonField"),
      t(`catalog.schemas.comparisonOption.${before.comparison}`),
      t(`catalog.schemas.comparisonOption.${after.comparison}`),
    );
  }
  if (before.on_card !== after.on_card) pair(t("catalog.schemas.onCard"), yesNo(before.on_card), yesNo(after.on_card));
  if (before.type === "choice" && after.type === "choice" && choicesOf(before) !== choicesOf(after)) {
    pair(t("catalog.schemas.choices"), choicesLine(before) ?? "", choicesLine(after) ?? "");
  }
  return pairs;
}

/** True when two versions' attributes say the same, in the same order. */
export function sameAttributes(a: readonly PickedAttribute[], b: readonly PickedAttribute[]): boolean {
  const canonical = (list: readonly PickedAttribute[]) => JSON.stringify(list.map(pickedAttribute));
  return canonical(a) === canonical(b);
}

// What the published version fixes, key by key.

export interface FixedKey {
  readonly type: AttributeType;
  readonly unit: string | null;
  readonly values: readonly string[];
}

export type FixedKeys = Readonly<Record<string, FixedKey>>;

/** What the published version fixes for each of its keys: its type, its unit, its choices' values. */
export function fixedOf(published: readonly PickedAttribute[] | null): FixedKeys {
  const fixed: Record<string, FixedKey> = {};
  for (const attribute of published ?? []) {
    fixed[attribute.key] = {
      type: attribute.type,
      unit: attribute.type === "number" ? (attribute.unit ?? null) : null,
      values: attribute.type === "choice" ? attribute.choices.map((choice) => choice.value) : [],
    };
  }
  return fixed;
}

// The editor's form: every field as typed.

export interface ChoiceForm {
  readonly value: string;
  readonly label: string;
}

export interface AttributeForm {
  readonly key: string;
  readonly label: string;
  readonly type: AttributeType;
  readonly unit: string;
  readonly comparison: Comparison;
  readonly required: boolean;
  readonly on_card: boolean;
  /** Kept whatever the type, so a type changed back keeps its choices; sent only for a choice. */
  readonly choices: readonly ChoiceForm[];
}

/** A new attribute's form: a number, nothing typed. */
export function blankForm(): AttributeForm {
  return {
    key: "",
    label: "",
    type: "number",
    unit: "",
    comparison: "equal",
    required: false,
    on_card: false,
    choices: [blankChoice(), blankChoice()],
  };
}

export function blankChoice(): ChoiceForm {
  return { value: "", label: "" };
}

/** The form for a version's attributes. */
export function formsOf(attributes: readonly PickedAttribute[]): readonly AttributeForm[] {
  return attributes.map((attribute) => ({
    key: attribute.key,
    label: attribute.label,
    type: attribute.type,
    unit: attribute.type === "number" ? (attribute.unit ?? "") : "",
    comparison: attribute.comparison,
    required: attribute.required,
    on_card: attribute.on_card,
    choices: attribute.type === "choice" ? attribute.choices.map((c) => ({ ...c })) : [blankChoice(), blankChoice()],
  }));
}

const TYPES: readonly string[] = ["choice", "number", "boolean"];
const COMPARISONS: readonly string[] = ["equal", "at_least", "at_most"];
const TYPED_MAX = 200;

const isText = (value: unknown): value is string => typeof value === "string" && value.length <= TYPED_MAX;

/** The editor's attributes as the browser sent them (a JSON field), checked field by field; null for
 * anything the editor wouldn't send. */
export function formsFrom(json: string): readonly AttributeForm[] | null {
  // Forty attributes of fifty choices, each as long as the editor lets it be typed, stay under this.
  if (json.length > 800_000) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length > ATTRIBUTES_MAX) return null;
  const forms: AttributeForm[] = [];
  for (const item of parsed as unknown[]) {
    if (typeof item !== "object" || item === null) return null;
    const record = item as Record<string, unknown>;
    const { key, label, type, unit, comparison, required, on_card: onCard, choices } = record;
    if (!isText(key) || !isText(label) || !isText(unit)) return null;
    if (typeof type !== "string" || !TYPES.includes(type)) return null;
    if (typeof comparison !== "string" || !COMPARISONS.includes(comparison)) return null;
    if (typeof required !== "boolean" || typeof onCard !== "boolean") return null;
    if (!Array.isArray(choices) || choices.length > CHOICES_MAX) return null;
    const checked: ChoiceForm[] = [];
    for (const choice of choices as unknown[]) {
      if (typeof choice !== "object" || choice === null) return null;
      const { value, label: choiceLabel } = choice as Record<string, unknown>;
      if (!isText(value) || !isText(choiceLabel)) return null;
      checked.push({ value, label: choiceLabel });
    }
    forms.push({
      key,
      label,
      type: type as AttributeType,
      unit,
      comparison: comparison as Comparison,
      required,
      on_card: onCard,
      choices: checked,
    });
  }
  return forms;
}

/** A key suggested from a label, while the operator hasn't typed one: "Taille d'écran" gives
 * "taille_d_ecran". Empty when the label gives nothing usable, or starts with a figure ("4K"): a key
 * starts with a letter, and a guess dropping the figure would make "4K" and "8K" the same. */
export function keyFrom(label: string): string {
  const folded = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "_")
    .replace(/^_+/u, "")
    .slice(0, KEY_MAX)
    .replace(/_+$/u, "");
  return KEY.test(folded) ? folded : "";
}

// The draft's body, checked.

export type SchemaInvalid = "missing" | "format" | "tooLong" | "duplicate" | "fixed" | "fewChoices" | "tooMany";

/** Each refused field by its place in the form: `0.label`, `0.key`, `0.type`, `0.unit`, `0.choices`,
 * `0.choices.1.value`, `0.choices.1.label`; `form` for the whole schema. */
export type SchemaInvalidFields = Readonly<Record<string, SchemaInvalid>>;

/** A line of text as the contract takes it, trimmed and with its spaces joined, or why not. */
function textOf(
  typed: string,
  max: number,
  optional = false,
): { readonly text: string } | { readonly invalid: SchemaInvalid } {
  const text = typed.trim().replace(/\s+/gu, " ");
  if (text === "") return optional ? { text } : { invalid: "missing" };
  if (NOT_IN_A_LINE.test(text) || INVISIBLE_END.test(text)) return { invalid: "format" };
  if (text.length > max) return { invalid: "tooLong" };
  return { text };
}

/** The contract's CategorySchemaDraft from the editor's form, or each field it refuses. Studio checks
 * what the published version fixes against the version it read itself, never the browser's. */
export function draftBody(
  forms: readonly AttributeForm[],
  fixed: FixedKeys,
): { readonly body: { readonly attributes: readonly PickedAttribute[] } } | { readonly invalid: SchemaInvalidFields } {
  const invalid: Record<string, SchemaInvalid> = {};
  if (forms.length > ATTRIBUTES_MAX) invalid["form"] = "tooMany";
  const keys = new Set<string>();
  const attributes: PickedAttribute[] = [];
  forms.forEach((form, index) => {
    const at = (field: string) => `${String(index)}.${field}`;
    const label = textOf(form.label, LABEL_MAX);
    if ("invalid" in label) invalid[at("label")] = label.invalid;
    const key = form.key.trim();
    if (key === "") invalid[at("key")] = "missing";
    else if (key.length > KEY_MAX) invalid[at("key")] = "tooLong";
    else if (!KEY.test(key)) invalid[at("key")] = "format";
    else if (keys.has(key)) invalid[at("key")] = "duplicate";
    keys.add(key);
    const before = Object.hasOwn(fixed, key) ? fixed[key] : undefined;
    if (before !== undefined && before.type !== form.type) invalid[at("type")] = "fixed";
    const shared = {
      key,
      label: "text" in label ? label.text : "",
      required: form.required,
      on_card: form.on_card,
    };
    switch (form.type) {
      case "choice": {
        const values = new Set<string>();
        const choices: PickedChoice[] = [];
        form.choices.forEach((choice, place) => {
          const where = (field: string) => at(`choices.${String(place)}.${field}`);
          const value = choice.value.trim();
          if (value === "") invalid[where("value")] = "missing";
          else if (value.length > KEY_MAX) invalid[where("value")] = "tooLong";
          else if (!KEY.test(value)) invalid[where("value")] = "format";
          else if (values.has(value)) invalid[where("value")] = "duplicate";
          values.add(value);
          const choiceLabel = textOf(choice.label, LABEL_MAX);
          if ("invalid" in choiceLabel) invalid[where("label")] = choiceLabel.invalid;
          choices.push({ value, label: "text" in choiceLabel ? choiceLabel.text : "" });
        });
        if (choices.length < CHOICES_MIN || choices.length > CHOICES_MAX) invalid[at("choices")] = "fewChoices";
        else if (before?.type === "choice" && before.values.some((value) => !values.has(value))) {
          invalid[at("choices")] = "fixed";
        }
        attributes.push({ type: "choice", ...shared, comparison: "equal", choices });
        break;
      }
      case "number": {
        const unit = textOf(form.unit, UNIT_MAX, true);
        if ("invalid" in unit) invalid[at("unit")] = unit.invalid;
        const typed = "text" in unit ? unit.text : "";
        if (before?.type === "number" && (before.unit ?? "") !== typed) invalid[at("unit")] = "fixed";
        attributes.push({
          type: "number",
          ...shared,
          comparison: form.comparison,
          ...(typed === "" ? {} : { unit: typed }),
        });
        break;
      }
      case "boolean":
        attributes.push({ type: "boolean", ...shared, comparison: "equal" });
        break;
    }
  });
  return Object.keys(invalid).length > 0 ? { invalid } : { body: { attributes } };
}

/** The words for a refused field. */
export function invalidWords(why: SchemaInvalid, field: string): string {
  switch (why) {
    case "missing":
      return t("catalog.schemas.invalid.missing");
    case "format":
      return field.endsWith("key") || field.endsWith("value")
        ? t("catalog.schemas.invalid.keyFormat")
        : t("catalog.schemas.invalid.textFormat");
    case "tooLong":
      return t("catalog.schemas.invalid.tooLong", {
        max: field.endsWith("unit") ? UNIT_MAX : field.endsWith("key") || field.endsWith("value") ? KEY_MAX : LABEL_MAX,
      });
    case "duplicate":
      return field.endsWith("value")
        ? t("catalog.schemas.invalid.duplicateValue")
        : t("catalog.schemas.invalid.duplicateKey");
    case "fixed":
      return t("catalog.schemas.invalid.fixed");
    case "fewChoices":
      return t("catalog.schemas.invalid.fewChoices", { min: CHOICES_MIN, max: CHOICES_MAX });
    case "tooMany":
      return t("catalog.schemas.invalid.tooMany", { max: ATTRIBUTES_MAX });
  }
}

/** A new category's name, checked as the contract takes it. */
export function nameOf(typed: string): { readonly name: string } | { readonly invalid: SchemaInvalid } {
  const name = textOf(typed, NAME_MAX);
  return "text" in name ? { name: name.text } : name;
}

/** The value a refusal names, in a form: `0.label`, `0.choices`, `0.choices.1.value`. */
function valueAt(forms: readonly AttributeForm[], path: string): string | undefined {
  const [row = "", field = "", place, sub] = path.split(".");
  const form = forms[Number(row)];
  if (form === undefined || !/^[0-9]+$/u.test(row)) return undefined;
  if (field === "choices" && place === undefined) return JSON.stringify(form.choices);
  if (field === "choices") {
    const choice = form.choices[Number(place)];
    if (choice === undefined) return undefined;
    return sub === "value" ? choice.value : sub === "label" ? choice.label : undefined;
  }
  // A key is refused for what the other keys are too (taken twice), so its whole row and every key count.
  if (field === "key") return JSON.stringify([form.key, forms.map((other) => other.key)]);
  if (field === "type" || field === "unit") return JSON.stringify([form.key, form.type, form.unit]);
  if (field === "label") return form.label;
  return undefined;
}

/** The refusals still true of the form as it is now: a field changed since it was sent no longer
 * says it, nor does a row moved or removed; too many attributes holds while there are. */
export function stillInvalid(
  invalid: SchemaInvalidFields | undefined,
  sent: readonly AttributeForm[] | null,
  now: readonly AttributeForm[],
): SchemaInvalidFields {
  if (invalid === undefined || sent === null) return {};
  const kept: Record<string, SchemaInvalid> = {};
  for (const [path, why] of Object.entries(invalid)) {
    if (path === "form") {
      if (now.length > ATTRIBUTES_MAX) kept[path] = why;
      continue;
    }
    const before = valueAt(sent, path);
    if (before !== undefined && before === valueAt(now, path)) kept[path] = why;
  }
  return kept;
}
