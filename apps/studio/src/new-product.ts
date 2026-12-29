// A product added on one page (ADR-083; cat §2.1, §2.2, §3.2; studio §6.3; FQ53; T54, T64, T71), the parts that are
// rules rather than layout: what the page asks for a category and a general product, the name made from what's typed,
// what a new general product says of all its products, what the form still lacks, and what its server is sent.
// app/(studio)/catalogue/produits/nouveau/ is the page; src/new-product.test.ts tests these.
import { packText } from "./catalog.ts";
import { entryIdOf, type Attribute } from "./entries.ts";
import {
  displayOf,
  EMPTY,
  familyCreateBody,
  packOf,
  typedOf,
  variantCreateBody,
  type FormValues,
  type InvalidFields,
  type SchemaAttribute,
} from "./entry-form.ts";
import { photoWordsOf, type PhotoWords } from "./photos.ts";
import { idOf } from "./reading.ts";

/** A general product already in the catalog, as the page offers it. */
export interface OfferedFamily {
  readonly id: string;
  readonly title: string;
  /** What each of its products says, and what each must say besides. */
  readonly attributes: readonly Attribute[];
  readonly required: readonly string[];
  /** Its other names. */
  readonly aliases: readonly string[];
  /** Its version while it isn't published yet, null once it is. Such a draft is published with its product, and shows
   * its photo unless it has one (`pictured`). */
  readonly draft: number | null;
  readonly pictured: boolean;
  /** Its own category's attributes, when it's one under the category asked. */
  readonly schema?: readonly SchemaAttribute[];
}

/** The general product the new one goes in: one there is, a draft at the version the page showed, or one to create,
 * with what all its products say. */
export type FamilyAsked =
  | { readonly id: string; readonly draft?: number }
  | { readonly title: string; readonly attributes: Readonly<Record<string, string>> };

/** What the form follows of its general product: its name, what it says of all its products, and what each must say
 * besides. */
export interface General {
  readonly title: string;
  readonly stated: Readonly<Record<string, string>>;
  readonly required: readonly string[];
}

/** A general product of the catalog, as the form follows it. */
export const generalOf = ({ title, attributes, required }: OfferedFamily): General => ({
  title,
  stated: Object.fromEntries(attributes.map((attribute) => [attribute.key, typedOf(attribute)])),
  required,
});

/** What the page asks: first what the category or the general product requires, then the rest; never what the general
 * product already says (`stated`). */
export function askedOf(
  schema: readonly SchemaAttribute[],
  { stated, required }: General,
): { readonly first: readonly SchemaAttribute[]; readonly more: readonly SchemaAttribute[] } {
  const open = schema.filter((attribute) => !Object.hasOwn(stated, attribute.key));
  const first = (attribute: SchemaAttribute) => attribute.required || required.includes(attribute.key);
  return { first: open.filter(first), more: open.filter((attribute) => !first(attribute)) };
}

/** What all the products of a new general product say: what the category requires, as typed for its first one. */
export const commonOf = (schema: readonly SchemaAttribute[], values: FormValues): Readonly<Record<string, string>> =>
  Object.fromEntries(
    schema
      .filter((attribute) => attribute.required && (values.attributes[attribute.key] ?? "").trim() !== "")
      .map((attribute) => [attribute.key, (values.attributes[attribute.key] ?? "").trim()]),
  );

/** "Écran 43 pouces, Wi-Fi Oui". */
export const statedLine = (schema: readonly SchemaAttribute[], stated: Readonly<Record<string, string>>): string =>
  schema
    .filter((attribute) => Object.hasOwn(stated, attribute.key))
    .map((attribute) => `${attribute.label}\u00A0${displayOf(attribute, stated[attribute.key] ?? "")}`)
    .join(", ");

/** The product's name, until another is typed: "Télésahel 43TS · 43 pouces", its brand and reference then what the
 * category requires; without a brand, its general product's then what that one doesn't say. Its pack too, when it
 * isn't one piece. */
export function nameOf(
  values: FormValues,
  schema: readonly SchemaAttribute[],
  { title, stated }: Pick<General, "title" | "stated">,
): string {
  const who = values.generic ? title.trim() : [values.brand, values.model].map((word) => word.trim()).join(" ");
  const said: Readonly<Record<string, string>> = { ...values.attributes, ...stated };
  const what = schema
    .filter((a) => a.required && a.type !== "boolean" && (said[a.key] ?? "").trim() !== "")
    .filter((a) => !values.generic || !Object.hasOwn(stated, a.key))
    .map((a) => displayOf(a, (said[a.key] ?? "").trim()));
  const pack = packOf(values);
  if (who.trim() === "") return "";
  return [who.trim(), ...what, ...("pack" in pack && !byPiece(values) ? [packText(pack.pack)] : [])].join(" · ");
}

/** The pack of a product sold by the piece, as the form holds it. */
export const PIECE = {
  packCount: EMPTY.packCount,
  packSize: EMPTY.packSize,
  packUnit: EMPTY.packUnit,
  packContainer: EMPTY.packContainer,
} as const satisfies Partial<FormValues>;

/** Whether its pack is one piece, with no container or size said (T64). */
export function byPiece(values: FormValues): boolean {
  const pack = packOf(values);
  return "pack" in pack && pack.pack.count === 1 && pack.pack.container === undefined && pack.pack.size === undefined;
}

/** A name as the catalog compares it: its letters and digits alone, without accents or case. */
const plain = (words: string) =>
  words
    .toLowerCase()
    .replaceAll("œ", "oe")
    .replaceAll("æ", "ae")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/gu, " ")
    .trim();

/** The general product on offer that has this name, or this other name. */
export const knownAs = (offered: readonly OfferedFamily[], name: string): OfferedFamily | undefined =>
  offered.find((one) => [one.title, ...one.aliases].some((other) => plain(other) === plain(name)));

/** What the form lacks or refuses, before anything is sent: the fields by name, a new general product's as
 * "family_name". To be published, a product says all that's required of it. */
export function lacking({
  category,
  schema,
  offered,
  family,
  general,
  values,
  packed,
  written,
  publish,
}: {
  readonly category: string;
  readonly schema: readonly SchemaAttribute[];
  /** The general products the page offers. */
  readonly offered: readonly OfferedFamily[];
  readonly family: FamilyAsked;
  readonly general: General;
  readonly values: FormValues;
  /** Said to be sold in a pack: which one is asked. */
  readonly packed: boolean;
  /** Its name is written from the rest, which is what lacks when there's none yet. */
  readonly written: boolean;
  readonly publish: boolean;
}): InvalidFields {
  const invalid: Record<string, InvalidFields[string]> = {};
  if ("title" in family) {
    const built = familyCreateBody(category, schema, { ...EMPTY, ...family });
    const why = "invalid" in built ? built.invalid["title"] : undefined;
    if (why !== undefined) invalid["family_name"] = why;
    else if (knownAs(offered, family.title) !== undefined) invalid["family_name"] = "known";
  }
  const built = variantCreateBody("new", schema, undefined, {
    ...values,
    attributes: { ...values.attributes, ...general.stated },
  });
  if ("invalid" in built) {
    const { title, ...rest } = built.invalid;
    Object.assign(invalid, rest);
    if (title !== undefined && !(written && title === "missing")) invalid["title"] = title;
  }
  if (packed && byPiece(values)) invalid["pack_container"] = "missing";
  for (const { key, required } of askedOf(schema, general).first) {
    // Without a brand, what the category requires is what it is: even a draft says it (FQ53).
    if (!publish && !(values.generic && required)) continue;
    if ((values.attributes[key] ?? "").trim() === "") invalid[`attribute_${key}`] = "missing";
  }
  return invalid;
}

/** What the page sends its server. */
export interface NewProduct {
  readonly category: string;
  readonly family: FamilyAsked;
  readonly values: FormValues;
  /** Its photo, once its file has arrived: `copy` is the same file sent again for its general product, new or still
   * without a photo, which only takes one of a product like it (cat §4.1), when this one shows this very product. */
  readonly photo: { readonly id: string; readonly copy: string | null; readonly words: PhotoWords } | null;
  /** Published once made, or kept as a draft. */
  readonly publish: boolean;
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, max = 500) => (typeof value === "string" ? value.slice(0, max) : "");
const KEY = /^[a-z][a-z0-9_]{0,39}$/u;
const attributesOf = (value: unknown): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(isRecord(value) ? value : {})
      .filter(([key, said]) => KEY.test(key) && typeof said === "string")
      .slice(0, 100)
      .map(([key, said]) => [key, text(said, 100)]),
  );

/** The form's fields as the page sent them, checked only for shape: the bodies decide what they may say. */
function valuesFrom(value: unknown): FormValues {
  const from = isRecord(value) ? value : {};
  const conditions = Array.isArray(from["conditions"]) ? (from["conditions"] as readonly unknown[]) : [];
  return {
    ...EMPTY,
    title: text(from["title"]),
    brand: text(from["brand"]),
    model: text(from["model"]),
    grade: text(from["grade"]),
    gtin: text(from["gtin"], 40),
    generic: from["generic"] === true,
    packCount: text(from["packCount"], 20),
    packSize: text(from["packSize"], 20),
    packUnit: text(from["packUnit"], 4),
    packContainer: text(from["packContainer"]),
    attributes: attributesOf(from["attributes"]),
    conditions: conditions.filter((one): one is string => typeof one === "string").slice(0, 10),
    aliases: text(from["aliases"], 4000),
  };
}

function familyFrom(value: unknown): FamilyAsked | null {
  if (!isRecord(value)) return null;
  if (value["id"] === undefined) return { title: text(value["title"]), attributes: attributesOf(value["attributes"]) };
  const [id, draft] = [entryIdOf(value["id"]), value["draft"]];
  if (id === null || (draft !== undefined && !Number.isSafeInteger(draft))) return null;
  return typeof draft === "number" ? { id, draft } : { id };
}

/** What the page sent, or null for what it wouldn't. */
export function newProductOf(value: unknown): NewProduct | null {
  if (!isRecord(value)) return null;
  const category = entryIdOf(value["category"]);
  const family = familyFrom(value["family"]);
  if (category === null || family === null) return null;
  const sent = value["photo"];
  let photo: NewProduct["photo"] = null;
  if (sent !== null) {
    const id = isRecord(sent) ? idOf(sent["id"]) : null;
    if (!isRecord(sent) || id === null) return null;
    const words = photoWordsOf(sent["words"]);
    const copy = idOf(sent["copy"]);
    if ("title" in family && words.kind === "exact" && (copy === null || copy === id)) return null;
    photo = { id, copy, words };
  }
  return { category, family, values: valuesFrom(value["values"]), photo, publish: value["publish"] === true };
}
