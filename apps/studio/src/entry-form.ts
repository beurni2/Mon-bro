// S02's editors (cat §2.1, §2.2, §3.1, §8.2, §11.2; FQ53; T64), the parts that are rules rather than
// layout: a family's or a variant's fields as the form holds them, what the published version fixes,
// and the bodies the contract takes (CatalogFamilyCreate, CatalogVariantCreate, CatalogVersionChange)
// or what a form still lacks. Studio's server builds every body from what the form sent and the
// entry and category schema it read itself, never from what the browser says the entry was. The
// pages are app/(studio)/catalogue/produits/; src/entry-form.test.ts tests these.
import type { CatalogEntryBody, ProposalBody, StudioCategoryListBody } from "./api.ts";
import type { Attribute, Condition, EntryKind, EntryVersion } from "./entries.ts";
import { t } from "./strings.ts";

export type StudioCategory = StudioCategoryListBody["items"][number];
export type SchemaAttribute = NonNullable<StudioCategory["schema"]>["attributes"][number];
export type PackUnit = "g" | "kg" | "ml" | "l";
export const PACK_UNITS: readonly PackUnit[] = ["g", "kg", "ml", "l"];
export const CONDITIONS: readonly Condition[] = ["new", "used"];

/** An attribute an entry states, as the contract takes it. */
export type AttributeInput =
  | { readonly type: "choice"; readonly key: string; readonly value: string }
  | { readonly type: "number"; readonly key: string; readonly value: number }
  | { readonly type: "boolean"; readonly key: string; readonly value: boolean };

export interface PackInput {
  readonly count: number;
  readonly container?: string;
  readonly size?: { readonly value: number; readonly unit: PackUnit };
}

/** A form's fields as typed: text as the operator left it, each attribute by its key ("43", "true",
 * "full_hd"; "" when unstated), the conditions and required attributes ticked. */
export interface FormValues {
  readonly title: string;
  readonly brand: string;
  readonly model: string;
  readonly grade: string;
  readonly gtin: string;
  readonly generic: boolean;
  readonly packCount: string;
  readonly packSize: string;
  readonly packUnit: string;
  readonly packContainer: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly conditions: readonly string[];
  readonly required: readonly string[];
  readonly aliases: string;
  /** The required attributes the form showed a tick for, as Studio's server got the form; undefined
   * when every attribute of the schema had one. A family's requirement without its tick keeps what
   * the entry says. */
  readonly requiredListed?: readonly string[];
}

/** Why a field is refused, as the form says it next to the field. */
export type Invalid = "missing" | "unsized" | "format" | "tooLong" | "tooMany" | "kept" | "fixed" | "known";
/** The refused fields, by name: "title", "pack_count", "attribute_<key>", "conditions"… */
export type InvalidFields = Readonly<Record<string, Invalid>>;

export const EMPTY: FormValues = {
  title: "",
  brand: "",
  model: "",
  grade: "",
  gtin: "",
  generic: false,
  packCount: "1",
  packSize: "",
  packUnit: "",
  packContainer: "",
  attributes: {},
  conditions: ["new"],
  required: [],
  aliases: "",
};

const TITLE_MAX = { family: 80, variant: 120 } as const;
const TEXT_MAX = 60;
const CONTAINER_MAX = 40;
const ALIAS_MAX = 80;
const ALIASES_MAX = 30;
const ATTRIBUTES_MAX = 40;
const REQUIRED_MAX = 20;
const GTIN = /^[0-9]{8,14}$/u;

/** A number as the operator typed it, with a comma or a point ("1,5"), or null. */
export function numberOf(typed: string): number | null {
  const text = typed.trim().replace(/\s/gu, "").replace(",", ".");
  if (!/^[0-9]+(\.[0-9]+)?$/u.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** "télé 43 · télévision 43" (or commas, or one per line) as the contract's aliases, each once. */
export function aliasesOf(typed: string): readonly string[] {
  const all = typed
    .split(/[·,;\n]/u)
    .map((alias) => alias.trim().replace(/\s+/gu, " "))
    .filter((alias) => alias !== "");
  return [...new Set(all)];
}

/** An attribute's value as the form holds it. */
export function typedOf(value: { readonly type: string; readonly value: unknown }): string {
  if (value.type === "number" && typeof value.value === "number") return String(value.value).replace(".", ",");
  if (value.type === "boolean" && typeof value.value === "boolean") return value.value ? "true" : "false";
  return typeof value.value === "string" ? value.value : "";
}

/** True when a typed value says what the entry states, in its terms: a number by its value. */
function sameAsStated(stated: AttributeInput, typed: string): boolean {
  return stated.type === "number" ? numberOf(typed) === stated.value : typedOf(stated) === typed;
}

/** The form's fields for a version as saved. */
export function valuesOf(version: EntryVersion): FormValues {
  const pack = version.pack;
  return {
    title: version.title,
    brand: version.brand ?? "",
    model: version.model ?? "",
    grade: version.grade ?? "",
    gtin: version.gtin ?? "",
    generic: version.generic === true,
    packCount: pack === undefined ? "1" : String(pack.count),
    packSize: pack?.size === undefined ? "" : String(pack.size.value).replace(".", ","),
    packUnit: pack?.size?.unit ?? "",
    packContainer: pack?.container ?? "",
    attributes: Object.fromEntries(version.attributes.map((a) => [a.key, typedOf(a)])),
    conditions: version.conditions ?? [],
    required: version.required_attribute_keys ?? [],
    aliases: version.aliases.join(" · "),
  };
}

/** A shop's words for something the form can't hold, or holds otherwise: "Couleur", "Noir". */
export interface StatedWords {
  readonly label: string;
  readonly value: string;
}

/** A new variant's form as it starts from a shop's proposal (slice 4c; cat §6.1), with what it
 * couldn't take. */
export interface ProposalStart {
  readonly values: FormValues;
  /** What the shop stated that the form can't take: an attribute the category's schema doesn't have
   * (or has with another type, or without that choice), and Stage 1's free specs. */
  readonly left: readonly StatedWords[];
  /** The barcode the shop gave, never put in the form: a catalog barcode is one verified, and exact
   * lookup reads it once published (cat §3.3), so the operator types it after checking it. */
  readonly barcode?: string;
}

/** Whether a stated attribute fits the schema's: its type, and for a choice one of its choices. */
function fits(schema: SchemaAttribute, stated: Attribute): boolean {
  if (schema.type !== stated.type) return false;
  if (stated.type === "choice") return "choices" in schema && schema.choices.some((c) => c.value === stated.value);
  return true;
}

/**
 * A new variant's form from a shop's proposal as it stands now (cat §6.1, §3.2): its product's name
 * as the title, its brand, model, grade, barcode and pack, the attributes the category's published
 * schema has, keyed by it, and the condition sold as the one allowed (new when it says none). Exact
 * when it names a brand or a model (the form then asks for the brand), generic otherwise (FQ53, FQ158). No
 * alias, and no image: the shop's reference photos never become the catalog's image (T71). Every
 * field stays the operator's to change.
 */
export function proposalValues(
  described: ProposalBody["proposed"],
  condition: Condition | undefined,
  schema: readonly SchemaAttribute[],
): ProposalStart {
  const bySchema = new Map(schema.map((a) => [a.key, a]));
  const attributes: Record<string, string> = {};
  const left: StatedWords[] = [];
  for (const stated of described.attributes ?? []) {
    const attribute = bySchema.get(stated.key);
    if (attribute !== undefined && fits(attribute, stated)) attributes[stated.key] = typedOf(stated);
    else left.push({ label: stated.label, value: stated.display });
  }
  for (const spec of described.specs) left.push({ label: spec.label, value: spec.value });
  const pack = described.pack;
  return {
    values: {
      ...EMPTY,
      title: described.product_name,
      brand: described.brand ?? "",
      model: described.model ?? "",
      grade: described.grade ?? "",
      generic: described.brand === undefined && described.model === undefined,
      packCount: String(pack.count),
      packSize: pack.size === undefined ? "" : String(pack.size.value).replace(".", ","),
      packUnit: pack.size?.unit ?? "",
      packContainer: pack.container ?? "",
      attributes,
      conditions: [condition ?? "new"],
    },
    left,
    ...(described.gtin === undefined ? {} : { barcode: described.gtin }),
  };
}

/** The proposal's attributes a family states with another value ("Écran", "50 pouces"): a variant of
 * that family would state the family's (the check `family`), so the family may not be the one. */
export function statedOtherwise(
  described: { readonly attributes?: readonly Attribute[] },
  family: readonly Attribute[],
): readonly StatedWords[] {
  const byFamily = new Map(family.map((a) => [a.key, a]));
  return (described.attributes ?? []).flatMap((stated) => {
    const fixed = byFamily.get(stated.key);
    return fixed !== undefined && fixed.value !== stated.value ? [{ label: stated.label, value: stated.display }] : [];
  });
}

/** What the published version fixes (T64; CAT-07; cat §8.2): its brand, model, grade, pack and
 * generic flag, the attributes it states, the conditions it allows and a family's required
 * attributes. Before a first publication nothing is fixed; whether a variant is generic is chosen
 * once, when it's created, since the contract can't take a brand or a model away. */
export interface Fixed {
  readonly identity: boolean;
  readonly attributes: ReadonlySet<string>;
  readonly conditions: ReadonlySet<string>;
}

export function fixedOf(entry: CatalogEntryBody): Fixed {
  const published = entry.published;
  if (published === undefined) return { identity: false, attributes: new Set(), conditions: new Set() };
  return {
    identity: true,
    attributes: new Set(published.attributes.map((a) => a.key)),
    conditions: new Set(published.conditions ?? []),
  };
}

const textCheck = (value: string, max: number): Invalid | null => (value.length > max ? "tooLong" : null);

/** The attributes the form states, in the schema's order, or the refused ones. A value the entry
 * already states (`stated`) is taken as it stands, even if the schema no longer offers it as a
 * choice; an attribute the schema no longer lists keeps the value the entry stated, since a
 * published value never changes. */
export function attributesOf(
  schema: readonly SchemaAttribute[],
  values: FormValues,
  stated: readonly AttributeInput[] = [],
): { readonly inputs: readonly AttributeInput[] } | { readonly invalid: InvalidFields } {
  const inputs: AttributeInput[] = [];
  const invalid: Record<string, Invalid> = {};
  const was = new Map(stated.map((a) => [a.key, a]));
  for (const attribute of schema) {
    const typed = (values.attributes[attribute.key] ?? "").trim();
    if (typed === "") continue;
    const field = `attribute_${attribute.key}`;
    const before = was.get(attribute.key);
    if (before !== undefined && sameAsStated(before, typed)) {
      inputs.push(before);
    } else if (attribute.type === "number") {
      const value = numberOf(typed);
      if (value === null) invalid[field] = "format";
      else inputs.push({ type: "number", key: attribute.key, value });
    } else if (attribute.type === "boolean") {
      if (typed === "true" || typed === "false")
        inputs.push({ type: "boolean", key: attribute.key, value: typed === "true" });
      else invalid[field] = "format";
    } else if ("choices" in attribute && attribute.choices.some((choice) => choice.value === typed)) {
      inputs.push({ type: "choice", key: attribute.key, value: typed });
    } else {
      invalid[field] = "format";
    }
  }
  const listed = new Set(schema.map((a) => a.key));
  for (const input of was.values()) if (!listed.has(input.key)) inputs.push(input);
  if (inputs.length > ATTRIBUTES_MAX) invalid["attributes"] = "tooMany";
  return Object.keys(invalid).length > 0 ? { invalid } : { inputs };
}

/** A version's attributes as the contract takes them back. */
export function inputsOf(version: EntryVersion): readonly AttributeInput[] {
  return version.attributes.map((a): AttributeInput => {
    const value: unknown = a.value;
    if (typeof value === "number") return { type: "number", key: a.key, value };
    if (typeof value === "boolean") return { type: "boolean", key: a.key, value };
    return { type: "choice", key: a.key, value: String(value) };
  });
}

/** The pack as typed, or the refused fields. */
export function packOf(values: FormValues): { readonly pack: PackInput } | { readonly invalid: InvalidFields } {
  const invalid: Record<string, Invalid> = {};
  const count = values.packCount.trim();
  if (!/^[1-9][0-9]{0,5}$/u.test(count)) invalid["pack_count"] = count === "" ? "missing" : "format";
  const container = values.packContainer.trim();
  const containerCheck = textCheck(container, CONTAINER_MAX);
  if (containerCheck !== null) invalid["pack_container"] = containerCheck;
  const sizeTyped = values.packSize.trim();
  const unit = PACK_UNITS.find((u) => u === values.packUnit);
  let size: PackInput["size"];
  if (sizeTyped !== "" || values.packUnit !== "") {
    const value = numberOf(sizeTyped);
    if (value === null || value <= 0) invalid["pack_size"] = sizeTyped === "" ? "missing" : "format";
    else if (unit === undefined) invalid["pack_size"] = "missing";
    else size = { value, unit };
  }
  if (Object.keys(invalid).length > 0) return { invalid };
  return {
    pack: {
      count: Number(count),
      ...(container === "" ? {} : { container }),
      ...(size === undefined ? {} : { size }),
    },
  };
}

function aliasesCheck(values: FormValues): { readonly aliases: readonly string[] } | { readonly invalid: Invalid } {
  const aliases = aliasesOf(values.aliases);
  if (aliases.length > ALIASES_MAX) return { invalid: "tooMany" };
  if (aliases.some((alias) => alias.length > ALIAS_MAX)) return { invalid: "tooLong" };
  return { aliases };
}

const conditionsOf = (values: FormValues): readonly Condition[] =>
  CONDITIONS.filter((condition) => values.conditions.includes(condition));

/** The keys a family may require: the schema's, in its order. */
const requiredOf = (schema: readonly SchemaAttribute[], values: FormValues): readonly string[] =>
  schema.map((a) => a.key).filter((key) => values.required.includes(key));

export interface FamilyCreateBody {
  readonly category_id: string;
  readonly title: string;
  readonly attributes?: readonly AttributeInput[];
  readonly required_attribute_keys?: readonly string[];
  readonly aliases?: readonly string[];
}

/** A new family's body (CatalogFamilyCreate), from its category's published schema. */
export function familyCreateBody(
  categoryId: string,
  schema: readonly SchemaAttribute[],
  values: FormValues,
): { readonly body: FamilyCreateBody } | { readonly invalid: InvalidFields } {
  const invalid: Record<string, Invalid> = {};
  const title = values.title.trim();
  if (title === "") invalid["title"] = "missing";
  else if (title.length > TITLE_MAX.family) invalid["title"] = "tooLong";
  const attributes = attributesOf(schema, values);
  if ("invalid" in attributes) Object.assign(invalid, attributes.invalid);
  const required = requiredOf(schema, values);
  if (required.length > REQUIRED_MAX) invalid["required"] = "tooMany";
  const aliases = aliasesCheck(values);
  if ("invalid" in aliases) invalid["aliases"] = aliases.invalid;
  if (Object.keys(invalid).length > 0 || "invalid" in attributes || "invalid" in aliases) return { invalid };
  return {
    body: {
      category_id: categoryId,
      title,
      ...(attributes.inputs.length === 0 ? {} : { attributes: attributes.inputs }),
      ...(required.length === 0 ? {} : { required_attribute_keys: required }),
      ...(aliases.aliases.length === 0 ? {} : { aliases: aliases.aliases }),
    },
  };
}

export interface VariantCreateBody {
  readonly family_id: string;
  readonly title: string;
  readonly brand?: string;
  readonly model?: string;
  readonly grade?: string;
  readonly gtin?: string;
  readonly generic: boolean;
  readonly pack: PackInput;
  readonly attributes: readonly AttributeInput[];
  readonly conditions: readonly Condition[];
  readonly aliases?: readonly string[];
}

/** Whether it has no reference: what its category requires is then what says which product it is (FQ158). */
export const unreferenced = ({ generic, model }: Pick<FormValues, "generic" | "model">): boolean =>
  generic || model.trim() === "";

/** A text that names something has a letter or a digit: a dash names nothing. */
const NAMES = /[\p{L}\p{N}]/u;

/** A variant's text fields, checked: an exact one names its brand, and its reference when it has one; a
 * generic one neither (FQ53, FQ158). */
function variantTexts(values: FormValues, invalid: Record<string, Invalid>, published = false) {
  const texts = {
    brand: values.generic ? "" : values.brand.trim(),
    model: values.generic ? "" : values.model.trim(),
    grade: values.grade.trim(),
    gtin: values.gtin.trim(),
  };
  for (const field of ["brand", "model", "grade"] as const) {
    const check = textCheck(texts[field], TEXT_MAX);
    if (check !== null) invalid[field] = check;
  }
  if (!values.generic && texts.brand === "") invalid["brand"] = "missing";
  for (const field of ["brand", "model"] as const) {
    if (texts[field] !== "" && !published && !NAMES.test(texts[field])) invalid[field] = "format";
  }
  if (texts.gtin !== "" && !GTIN.test(texts.gtin)) invalid["gtin"] = "format";
  return texts;
}

/** What says which product one without a reference is, still to state: each attribute its category requires (FQ53,
 * FQ158). The service keeps no draft without them. */
function unstated(schema: readonly SchemaAttribute[], attributes: FormValues["attributes"]): Record<string, Invalid> {
  const lacks = schema.filter(({ key, required }) => required && (attributes[key] ?? "").trim() === "");
  return Object.fromEntries(lacks.map(({ key }) => [`attribute_${key}`, "missing" as const]));
}

/** Whether a refusal is of an attribute the page doesn't ask: its category changed since the page read it. */
export const unasked = (invalid: InvalidFields, asked: readonly SchemaAttribute[]): boolean =>
  Object.keys(invalid).some(
    (name) => name.startsWith("attribute_") && !asked.some(({ key }) => name === `attribute_${key}`),
  );

/** A new variant's body (CatalogVariantCreate), in a family, from its category's published schema.
 * The family's own values come first and can't be changed here: every variant states them (the
 * check `family`). */
export function variantCreateBody(
  familyId: string,
  schema: readonly SchemaAttribute[],
  family: EntryVersion | undefined,
  values: FormValues,
): { readonly body: VariantCreateBody } | { readonly invalid: InvalidFields } {
  const invalid: Record<string, Invalid> = {};
  const title = values.title.trim();
  if (title === "") invalid["title"] = "missing";
  else if (title.length > TITLE_MAX.variant) invalid["title"] = "tooLong";
  const texts = variantTexts(values, invalid);
  const pack = packOf(values);
  if ("invalid" in pack) Object.assign(invalid, pack.invalid);
  const familyValues = family === undefined ? [] : inputsOf(family);
  const forced: FormValues = {
    ...values,
    attributes: { ...values.attributes, ...Object.fromEntries(familyValues.map((a) => [a.key, typedOf(a)])) },
  };
  const attributes = attributesOf(schema, forced, familyValues);
  if ("invalid" in attributes) Object.assign(invalid, attributes.invalid);
  if (unreferenced(values)) Object.assign(invalid, unstated(schema, forced.attributes));
  const conditions = conditionsOf(values);
  if (conditions.length === 0) invalid["conditions"] = "missing";
  const aliases = aliasesCheck(values);
  if ("invalid" in aliases) invalid["aliases"] = aliases.invalid;
  if (Object.keys(invalid).length > 0 || "invalid" in pack || "invalid" in attributes || "invalid" in aliases) {
    return { invalid };
  }
  return {
    body: {
      family_id: familyId,
      title,
      ...(texts.brand === "" ? {} : { brand: texts.brand }),
      ...(texts.model === "" ? {} : { model: texts.model }),
      ...(texts.grade === "" ? {} : { grade: texts.grade }),
      ...(texts.gtin === "" ? {} : { gtin: texts.gtin }),
      generic: values.generic,
      pack: pack.pack,
      attributes: attributes.inputs,
      conditions,
      ...(aliases.aliases.length === 0 ? {} : { aliases: aliases.aliases }),
    },
  };
}

export interface VersionChangeBody {
  readonly title?: string;
  readonly brand?: string;
  readonly model?: string;
  readonly grade?: string;
  readonly gtin?: string;
  readonly pack?: PackInput;
  readonly attributes?: readonly AttributeInput[];
  readonly required_attribute_keys?: readonly string[];
  readonly conditions?: readonly Condition[];
  readonly aliases?: readonly string[];
  readonly ready_for_review?: boolean;
  /** The photos it shows, one to five, the first its main one (ADR-084). */
  readonly image_ids?: readonly string[];
}

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value) => b.includes(value));
const attributeKey = (a: AttributeInput) => `${a.key}=${a.type}=${String(a.value)}`;
const packKey = (pack: PackInput | undefined) =>
  pack === undefined
    ? ""
    : `${String(pack.count)}|${pack.container ?? ""}|${pack.size === undefined ? "" : `${String(pack.size.value)}${pack.size.unit}`}`;

/**
 * The next version's body (CatalogVersionChange): only the fields the operator changed from the
 * version the save starts from (the draft, else the published version), so a save never rewrites
 * what it didn't touch. A field the form didn't show (an attribute without its control, a
 * requirement without its tick, as when the schema the page read didn't list it) keeps what the
 * entry says. A variant states its family's values (`family`; the check `family`), except one its
 * published version already fixes. A draft marked ready for review loses the mark with its next save
 * (ADR-073). A field the contract can't empty (a reference, a barcode) is refused as `kept` when emptied; a
 * field the published version fixes is refused as `fixed` when changed, since the API would answer
 * MATERIAL_CHANGE (Studio offers another product instead). Before its first publication, a variant without a
 * reference states what its category requires (FQ158). Nothing changed is `unchanged`, and nothing is sent.
 */
export function changeBody(
  entry: CatalogEntryBody,
  schema: readonly SchemaAttribute[],
  values: FormValues,
  family: readonly AttributeInput[] = [],
): { readonly body: VersionChangeBody } | { readonly invalid: InvalidFields } | { readonly unchanged: true } {
  const base = entry.draft ?? entry.published;
  if (base === undefined) return { unchanged: true };
  const kind: EntryKind = entry.kind;
  const fixed = fixedOf(entry);
  const stated = inputsOf(base);
  const typed: Record<string, string> = { ...values.attributes };
  for (const a of stated) if (!Object.hasOwn(values.attributes, a.key)) typed[a.key] = typedOf(a);
  const forced = family.filter((a) => !fixed.attributes.has(a.key));
  for (const a of forced) typed[a.key] = typedOf(a);
  const invalid: Record<string, Invalid> = {};
  const body: { -readonly [K in keyof VersionChangeBody]: VersionChangeBody[K] } = {};
  const title = values.title.trim();
  if (title === "") invalid["title"] = "missing";
  else if (title.length > TITLE_MAX[kind]) invalid["title"] = "tooLong";
  else if (title !== base.title) body["title"] = title;

  if (kind === "variant") {
    const texts = variantTexts({ ...values, generic: base.generic === true }, invalid, fixed.identity);
    for (const field of ["brand", "model", "grade", "gtin"] as const) {
      if (invalid[field] !== undefined) continue;
      const was = base[field] ?? "";
      if (texts[field] === was) continue;
      if (texts[field] === "") invalid[field] = "kept";
      else if (fixed.identity && field !== "gtin") invalid[field] = "fixed";
      else body[field] = texts[field];
    }
    const pack = packOf(values);
    if ("invalid" in pack) Object.assign(invalid, pack.invalid);
    else if (packKey(pack.pack) !== packKey(base.pack)) {
      if (fixed.identity) invalid["pack_count"] = "fixed";
      else body["pack"] = pack.pack;
    }
    const conditions = conditionsOf(values);
    if (conditions.length === 0) invalid["conditions"] = "missing";
    else if (!sameSet(conditions, base.conditions ?? [])) {
      if ([...fixed.conditions].some((c) => !conditions.includes(c as Condition))) invalid["conditions"] = "fixed";
      else body["conditions"] = conditions;
    }
  } else {
    const keys = schema.map((a) => a.key);
    const shown = values.requiredListed ?? keys;
    const was = base.required_attribute_keys ?? [];
    const required = [
      ...keys.filter((key) => (shown.includes(key) ? values.required.includes(key) : was.includes(key))),
      ...was.filter((key) => !keys.includes(key)),
    ];
    if (required.length > REQUIRED_MAX) invalid["required"] = "tooMany";
    else if (!sameSet(required, was)) {
      if (fixed.identity) invalid["required"] = "fixed";
      else body["required_attribute_keys"] = required;
    }
  }

  const accepted = new Map([...stated, ...forced].map((a) => [a.key, a]));
  const attributes = attributesOf(schema, { ...values, attributes: typed }, [...accepted.values()]);
  if ("invalid" in attributes) Object.assign(invalid, attributes.invalid);
  else if (!sameSet(attributes.inputs.map(attributeKey), stated.map(attributeKey))) {
    const now = new Map(attributes.inputs.map((a) => [a.key, attributeKey(a)]));
    const moved = stated.filter((a) => fixed.attributes.has(a.key) && now.get(a.key) !== attributeKey(a));
    for (const a of moved) invalid[`attribute_${a.key}`] = "fixed";
    if (moved.length === 0) body["attributes"] = attributes.inputs;
  }
  const none = unreferenced({ ...values, generic: base.generic === true }) && invalid["model"] === undefined;
  if (kind === "variant" && !fixed.identity && none) Object.assign(invalid, unstated(schema, typed));

  const aliases = aliasesCheck(values);
  if ("invalid" in aliases) invalid["aliases"] = aliases.invalid;
  else if (!sameSet(aliases.aliases, base.aliases)) body["aliases"] = aliases.aliases;
  // Studio no longer marks a draft ready for review (ADR-073). One marked before, or a new draft that
  // would take the published version's mark, is saved without it, so the list's "Brouillon" finds it.
  if (base.ready_for_review && Object.keys(body).length > 0) body["ready_for_review"] = false;

  if (Object.keys(invalid).length > 0) return { invalid };
  if (Object.keys(body).length === 0) return { unchanged: true };
  return { body };
}

/** The form's fields as a form sent them (each control's name below), checked only for shape: the
 * bodies above decide what they may say. */
export function formValuesOf(form: FormData): FormValues {
  const text = (name: string, max = 500) => {
    const value = form.get(name);
    return typeof value === "string" ? value.slice(0, max) : "";
  };
  const all = (name: string) =>
    form
      .getAll(name)
      .filter((v): v is string => typeof v === "string")
      .slice(0, 50);
  const attributes: Record<string, string> = {};
  for (const [name, value] of form.entries()) {
    const key = /^attribute_([a-z][a-z0-9_]{0,39})$/u.exec(name)?.[1];
    if (key !== undefined && typeof value === "string") attributes[key] = value.slice(0, 100);
  }
  return {
    title: text("title"),
    brand: text("brand"),
    model: text("model"),
    grade: text("grade"),
    gtin: text("gtin", 40),
    generic: text("generic") === "true",
    packCount: text("pack_count", 20),
    packSize: text("pack_size", 20),
    packUnit: text("pack_unit", 4),
    packContainer: text("pack_container"),
    attributes,
    conditions: all("conditions"),
    required: all("required"),
    aliases: text("aliases", 4000),
    requiredListed: all("required_listed"),
  };
}

/** The form's fields for an entry's editor: its latest version's. */
export function startOf(entry: CatalogEntryBody): FormValues | null {
  const version = entry.draft ?? entry.published;
  if (version === undefined) return null;
  return valuesOf(version);
}

/** The category an entry belongs to, and its published schema's attributes (none before one is
 * published, so no attribute can be stated). */
export function schemaOf(categories: readonly StudioCategory[] | null, categoryId: string): readonly SchemaAttribute[] {
  return categories?.find((c) => c.id === categoryId)?.schema?.attributes ?? [];
}

/** A value as the form holds it, in words: "43 pouces", "Oui", "Full HD". */
export function displayOf(attribute: SchemaAttribute, value: string): string {
  if (value === "") return t("catalog.entries.edit.unset");
  if (attribute.type === "boolean") return t(value === "true" ? "catalog.entries.edit.yes" : "catalog.entries.edit.no");
  if (attribute.type === "number") {
    const unit = "unit" in attribute && typeof attribute.unit === "string" ? attribute.unit : "";
    return unit === "" ? value : `${value}\u00A0${unit}`;
  }
  return ("choices" in attribute ? attribute.choices.find((c) => c.value === value)?.label : undefined) ?? value;
}

/** A form's fields as compared: text trimmed and its spaces collapsed, numbers as numbers, aliases
 * and ticks as sets, so "1,5" and "1.5", or "a, b" and "a · b", are the same. */
export function canonical(values: FormValues): Readonly<Record<string, string>> {
  const text = (value: string) => value.trim().replace(/\s+/gu, " ");
  const number = (value: string) => {
    const parsed = numberOf(value);
    return parsed === null ? text(value) : String(parsed);
  };
  const set = (list: readonly string[]) => [...new Set(list)].sort().join("|");
  const fields: Record<string, string> = {
    title: text(values.title),
    brand: text(values.brand),
    model: text(values.model),
    grade: text(values.grade),
    gtin: text(values.gtin),
    generic: String(values.generic),
    packCount: number(values.packCount),
    packSize: number(values.packSize),
    packUnit: values.packUnit,
    packContainer: text(values.packContainer),
    conditions: set(values.conditions),
    required: set(values.required),
    aliases: set(aliasesOf(values.aliases)),
  };
  for (const [key, value] of Object.entries(values.attributes)) {
    if (text(value) !== "") fields[`attribute_${key}`] = number(value);
  }
  return fields;
}

export const fieldNames = (a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>) => [
  ...new Set([...Object.keys(a), ...Object.keys(b)]),
];

/** The form's control a compared field belongs to ("packUnit" is the pack's size). */
const CONTROL: Readonly<Record<string, string>> = {
  packCount: "pack_count",
  packSize: "pack_size",
  packUnit: "pack_size",
  packContainer: "pack_container",
};

/** The controls whose value changed between two forms: a refusal said beside a control the
 * operator has changed since is no longer said. */
export function changedFields(before: FormValues, after: FormValues): ReadonlySet<string> {
  const a = canonical(before);
  const b = canonical(after);
  return new Set(
    fieldNames(a, b)
      .filter((name) => (a[name] ?? "") !== (b[name] ?? ""))
      .map((name) => CONTROL[name] ?? name),
  );
}

/** The refusals still to say: those of the controls unchanged since the refusal. */
export function stillInvalid(
  invalid: InvalidFields | undefined,
  refused: FormValues | null,
  now: FormValues,
): InvalidFields | undefined {
  if (invalid === undefined || refused === null) return invalid;
  const changed = changedFields(refused, now);
  // A pack that isn't said is any of its controls.
  const pack = [...new Set(Object.values(CONTROL))].some((name) => changed.has(name));
  const answered = (name: string, why: Invalid) =>
    changed.has(name) ||
    (name === "pack_container" && why === "missing" && pack) ||
    // A reference answers for what it weighs or holds, and nothing asks it before a brand is typed (FQ158).
    (why === "unsized" && (changed.has("model") || (!now.generic && now.brand.trim() === "")));
  return Object.fromEntries(Object.entries(invalid).filter(([name, why]) => !answered(name, why)));
}
