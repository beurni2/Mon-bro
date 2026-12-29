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
  unreferenced,
  variantCreateBody,
  type FormValues,
  type InvalidFields,
  type SchemaAttribute,
} from "./entry-form.ts";
import { placedOf, type PlacedPhoto } from "./photos.ts";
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

/** Words without accents or case. */
const folded = (words: string) =>
  words.toLowerCase().replaceAll("œ", "oe").replaceAll("æ", "ae").normalize("NFKD").replace(/\p{M}/gu, "");

/** A name as the catalog compares it: its letters and digits alone, without accents or case. */
const plain = (words: string) =>
  folded(words)
    .replace(/[^a-z0-9]+/gu, " ")
    .trim();

/** Whether some words say others already, each whole. */
const says = (words: string, others: string) =>
  plain(others) !== "" && ` ${plain(words)} `.includes(` ${plain(others)} `);

/** Whether a name states a value as it's written, between spaces: « 5 L » isn't in « 0,5 L », nor « S » in « Levi's ». */
const states = (name: string, value: string) =>
  ` ${folded(name).split(/\s+/u).join(" ")} `.includes(` ${folded(value).split(/\s+/u).join(" ")} `);

/** Its brand and reference; one alone when it says the other already. */
function makerOf({ brand, model }: Pick<FormValues, "brand" | "model">): string {
  if (says(brand, model)) return brand.trim();
  return says(model, brand) ? model.trim() : `${brand.trim()} ${model.trim()}`.trim();
}

/** "savon" as "Savon"; a first word with a capital of its own, as "iPhone", as it is. */
const capital = (words: string) =>
  words.replace(/^\p{Ll}(?=[^\p{Lu}\s]*(?:\s|$))/u, (letter) => letter.toLocaleUpperCase("fr"));

/** The product's name, until another is typed: "Téléviseur · Télésahel 43TS · 43 pouces" (ADR-093). What it is, by
 * its general product's name; its brand and reference; what the category requires, unless that name states it; its
 * pack, when it isn't one piece. */
export function nameOf(
  values: FormValues,
  schema: readonly SchemaAttribute[],
  { title, stated }: Pick<General, "title" | "stated">,
): string {
  const what = capital(title.trim());
  const maker = values.generic ? "" : capital(makerOf(values));
  const who = (says(maker, what) ? [maker] : says(what, maker) ? [what] : [what, maker]).filter((part) => part !== "");
  if (who.length === 0) return "";
  const stating: Readonly<Record<string, string>> = { ...values.attributes, ...stated };
  const required = schema
    .filter((a) => a.required && a.type !== "boolean" && (stating[a.key] ?? "").trim() !== "")
    .map((a) => displayOf(a, (stating[a.key] ?? "").trim()))
    .filter((value) => !states(what, value));
  const pack = packOf(values);
  return [...who, ...required, ...("pack" in pack && !byPiece(values) ? [packText(pack.pack)] : [])].join(" · ");
}

/** Whether what one weighs or holds says which product it is: it has no reference, without a brand or once its
 * brand is typed. Two shops' prices are then compared by it, and a published pack no longer changes (FQ158, T64). */
export const sizeAsked = (values: FormValues): boolean =>
  unreferenced(values) && (values.generic || values.brand.trim() !== "");

/** Whether the form says it's sold in a pack: several, or in something. */
export const inPack = ({ packCount, packContainer }: FormValues): boolean =>
  packCount.trim() !== EMPTY.packCount || packContainer.trim() !== "";

/** The form of a product said to be sold by the piece: no pack, and what one weighs or holds only where it's asked. */
export const asPiece = (values: FormValues): FormValues => ({
  ...values,
  packCount: EMPTY.packCount,
  packContainer: EMPTY.packContainer,
  ...(sizeAsked(values) ? {} : { packSize: EMPTY.packSize, packUnit: EMPTY.packUnit }),
});

/** Whether its pack is one piece, with no container or size said (T64). */
export function byPiece(values: FormValues): boolean {
  const pack = packOf(values);
  return "pack" in pack && pack.pack.count === 1 && pack.pack.container === undefined && pack.pack.size === undefined;
}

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
  unsized,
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
  /** Said to have no weight or volume to give. */
  readonly unsized: boolean;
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
  if (publish && !unsized && sizeAsked(values) && invalid["pack_size"] === undefined && values.packSize.trim() === "") {
    invalid["pack_size"] = "unsized";
  }
  for (const { key } of publish ? askedOf(schema, general).first : []) {
    if ((values.attributes[key] ?? "").trim() === "") invalid[`attribute_${key}`] = "missing";
  }
  return invalid;
}

/** What the page sends its server. */
export interface NewProduct {
  readonly category: string;
  readonly family: FamilyAsked;
  readonly values: FormValues;
  /** Its photos, once their files have arrived, the first its main one. */
  readonly photos: readonly PlacedPhoto[];
  /** The main one's file sent again for its general product, new or still without a photo, which only takes one of a
   * product like it (cat §4.1), when it shows this very product. */
  readonly copy: string | null;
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
  const [photos, copy] = [placedOf(value["photos"]), idOf(value["copy"])];
  if (photos === null) return null;
  const twice = "title" in family && photos[0]?.words?.kind === "exact";
  if ((twice && copy === null) || photos.some(({ id }) => id === copy)) return null;
  return { category, family, values: valuesFrom(value["values"]), photos, copy, publish: value["publish"] === true };
}
