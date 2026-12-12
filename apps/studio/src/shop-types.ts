// S02 / Types de boutique (handoff 3's F24; cat §2.1, §3.1; T65): a shop type is navigation only. It
// says which categories and families a merchant choosing it browses first in Mes produits; it
// registers nothing and opens no demand. What reaches Studio's pages is picked here, field by field
// (T9), and a form's fields are checked here before any is sent.
import { cleanReason } from "./command.ts";
import { categoryIdOf, nameOf, type SchemaInvalid } from "./schemas.ts";

/** The contract's limits on a shop type (ShopTypeCreate). */
export const TYPE_NAME_MAX = 60;
export const TYPE_CATEGORIES_MAX = 30;
export const TYPE_FAMILIES_MAX = 200;

export interface ShopTypeFamily {
  readonly id: string;
  readonly title: string;
}

export interface PickedShopType {
  readonly id: string;
  readonly name: string;
  readonly categoryIds: readonly string[];
  /** By Studio's current title: the draft's, else the latest published one's. */
  readonly families: readonly ShopTypeFamily[];
  readonly version: number;
  readonly updatedAt: string;
}

export interface PickedPreview {
  readonly categories: readonly { readonly id: string; readonly name: string }[];
  readonly families: number;
  readonly variants: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const count = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const text = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

/** The ids of a list, each one Studio would open, else null. */
function idsOf(value: unknown): readonly string[] | null {
  if (!Array.isArray(value)) return null;
  const ids = value.map(categoryIdOf);
  return ids.every((id): id is string => id !== null) ? ids : null;
}

/** One shop type as Studio's pages show it, or null for an item that breaks the contract. */
export function pickedShopType(value: unknown): PickedShopType | null {
  if (!isRecord(value)) return null;
  const id = categoryIdOf(value["id"]);
  const categoryIds = idsOf(value["category_ids"]);
  const families = value["families"];
  const version = value["version"];
  if (id === null || !text(value["name"]) || categoryIds === null || !Array.isArray(families)) return null;
  if (!count(version) || version < 1 || typeof value["updated_at"] !== "string") return null;
  const picked = families.map((family: unknown) => {
    if (!isRecord(family)) return null;
    const familyId = categoryIdOf(family["id"]);
    return familyId !== null && text(family["title"]) ? { id: familyId, title: family["title"] } : null;
  });
  if (!picked.every((family): family is ShopTypeFamily => family !== null)) return null;
  return {
    id,
    name: value["name"],
    categoryIds,
    families: picked,
    version,
    updatedAt: value["updated_at"],
  };
}

/** Every shop type of a list, or null when any item breaks the contract: a page shows them all or
 * says it can't, never a list with one left out. */
export function pickedShopTypes(value: unknown): readonly PickedShopType[] | null {
  if (!isRecord(value) || !Array.isArray(value["items"])) return null;
  const items = value["items"].map(pickedShopType);
  return items.every((item): item is PickedShopType => item !== null) ? items : null;
}

/** What a merchant choosing `typeId` would browse, or null for an answer about another type or one
 * that breaks the contract. */
export function pickedPreview(value: unknown, typeId: string): PickedPreview | null {
  if (!isRecord(value) || !isRecord(value["shop_type"]) || value["shop_type"]["id"] !== typeId) return null;
  const categories = value["categories"];
  const { families, variants } = value;
  if (!Array.isArray(categories) || !count(families) || !count(variants)) return null;
  const picked = categories.map((category: unknown) => {
    if (!isRecord(category)) return null;
    const id = categoryIdOf(category["id"]);
    return id !== null && text(category["name"]) ? { id, name: category["name"] } : null;
  });
  if (!picked.every((category): category is { id: string; name: string } => category !== null)) return null;
  return { categories: picked, families, variants };
}

/** A shop type's form as typed: its name, its categories and families ticked, the reason. */
export interface TypeForm {
  readonly name: string;
  readonly categoryIds: readonly string[];
  readonly familyIds: readonly string[];
  readonly reason: string;
}

export interface TypeInvalid {
  readonly name?: SchemaInvalid | "taken";
  readonly categories?: "tooMany" | "refused";
  readonly families?: "tooMany" | "refused";
  readonly reason?: "missing" | "tooLong";
}

/** A form's fields as the contract takes them. */
export interface CheckedType {
  readonly name: string;
  readonly categoryIds: readonly string[];
  readonly familyIds: readonly string[];
  readonly reason: string;
}

const unique = (ids: readonly string[]) => [...new Set(ids)];

/** The form's fields as the contract takes them, or what's wrong with each. An id Studio wouldn't
 * open (a tampered form) refuses its list rather than being dropped. */
export function checkedType(form: TypeForm): { readonly checked: CheckedType } | { readonly invalid: TypeInvalid } {
  const name = nameOf(form.name);
  const categoryIds = form.categoryIds.map(categoryIdOf);
  const familyIds = form.familyIds.map(categoryIdOf);
  const categoriesOk = categoryIds.every((id): id is string => id !== null);
  const familiesOk = familyIds.every((id): id is string => id !== null);
  const categories = categoriesOk ? unique(categoryIds) : [];
  const families = familiesOk ? unique(familyIds) : [];
  const reason = cleanReason(form.reason);
  const invalid: TypeInvalid = {
    ...("invalid" in name ? { name: name.invalid } : {}),
    ...(!categoriesOk
      ? { categories: "refused" as const }
      : categories.length > TYPE_CATEGORIES_MAX
        ? { categories: "tooMany" as const }
        : {}),
    ...(!familiesOk
      ? { families: "refused" as const }
      : families.length > TYPE_FAMILIES_MAX
        ? { families: "tooMany" as const }
        : {}),
    ...(reason === null ? { reason: form.reason.trim() === "" ? ("missing" as const) : ("tooLong" as const) } : {}),
  };
  if ("invalid" in name || reason === null || Object.keys(invalid).length > 0) return { invalid };
  return { checked: { name: name.name, categoryIds: categories, familyIds: families, reason } };
}

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && new Set([...a, ...b]).size === a.length;

/** Whether the type, as read, already says what the form says. */
export function sameAsForm(type: PickedShopType, checked: CheckedType): boolean {
  return (
    type.name === checked.name &&
    sameSet(type.categoryIds, checked.categoryIds) &&
    sameSet(
      type.families.map((family) => family.id),
      checked.familyIds,
    )
  );
}

/** The change's body: only the fields the form changed, each replacing the old one, with the reason;
 * null when it changes nothing (the contract refuses a reason alone). */
export function changeBody(
  type: PickedShopType,
  checked: CheckedType,
): {
  readonly name?: string;
  readonly category_ids?: readonly string[];
  readonly family_ids?: readonly string[];
  readonly reason: string;
} | null {
  if (sameAsForm(type, checked)) return null;
  return {
    ...(type.name === checked.name ? {} : { name: checked.name }),
    ...(sameSet(type.categoryIds, checked.categoryIds) ? {} : { category_ids: checked.categoryIds }),
    ...(sameSet(
      type.families.map((family) => family.id),
      checked.familyIds,
    )
      ? {}
      : { family_ids: checked.familyIds }),
    reason: checked.reason,
  };
}

/** A new type's body: its name, its categories, no family yet (they're added on its page), the reason. */
export function createBody(checked: CheckedType): {
  readonly name: string;
  readonly category_ids: readonly string[];
  readonly family_ids: readonly string[];
  readonly reason: string;
} {
  return {
    name: checked.name,
    category_ids: checked.categoryIds,
    family_ids: checked.familyIds,
    reason: checked.reason,
  };
}

/** A family a search found: a draft one is shown to shops only once published. */
export interface FoundFamily extends ShopTypeFamily {
  readonly draft: boolean;
}

/** The families a search found that a type may take: each family not archived (the contract refuses an
 * archived one added), by Studio's current title, or null for an answer that breaks the contract. */
export function foundFamilies(value: unknown): readonly FoundFamily[] | null {
  if (!isRecord(value) || !Array.isArray(value["items"])) return null;
  const found: FoundFamily[] = [];
  for (const item of value["items"] as unknown[]) {
    if (!isRecord(item)) return null;
    const id = categoryIdOf(item["id"]);
    if (id === null) return null;
    if (item["kind"] !== "family" || item["state"] === "archived") continue;
    const version = isRecord(item["draft"]) ? item["draft"] : isRecord(item["published"]) ? item["published"] : null;
    if (version === null || !text(version["title"])) return null;
    found.push({ id, title: version["title"], draft: item["state"] === "draft" });
  }
  return found;
}

/** The family search's query for the contract's listStudioCatalog: families only, the words given. */
export function familySearchQuery(words: string): string {
  return `?${new URLSearchParams({ kind: "family", q: words, limit: "20" }).toString()}`;
}

const PATHS = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

/** Categories by their path in French order, so each follows its parent. */
export function byPath<T extends { readonly path: string }>(choices: readonly T[]): readonly T[] {
  return [...choices].sort((a, b) => PATHS.compare(a.path, b.path));
}
