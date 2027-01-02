// S02's catalog (spec §6, §19, §24, §26; cat §6.1, §6.3; ux §19, §27; T54, T59; FQ79), the parts that
// are rules rather than layout: the ids and the categories' tree, how a proposed pack reads, and the
// checks a merge asks for before it's sent. The queue's filters and a submission's words are
// src/submissions.ts's, the decisions on one src/submission-decision.ts's. The pages and the server
// steps use these; src/catalog.test.ts tests them.
import type { ProposalBody, VariantBody } from "./api.ts";
import { cleanReason } from "./command.ts";
import { t } from "./strings.ts";
import { foldPhrase } from "./phrase.ts";

export type ProposalStatus = ProposalBody["status"];
export type Pack = ProposalBody["proposed"]["pack"];

/** An id as the contract writes them ("cpr_riz_5kg"), or null. */
export function idOf(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/u.test(value) ? value : null;
}

/**
 * Whether a category is the one named or one of its subcategories, as listStudioCatalog reads
 * `category_id` (slice 4c: a variant or family prepared for a proposal belongs to its category):
 * true or false from the catalog's categories, each with its parent; null when they couldn't be read
 * or don't hold the category, so nothing can be said beyond the same id.
 */
export function withinCategory(
  categories: readonly { readonly id: string; readonly parent_id?: string | undefined }[] | null,
  root: string,
  category: string,
): boolean | null {
  if (category === root) return true;
  if (categories === null) return null;
  const parents = new Map(categories.map((c) => [c.id, c.parent_id]));
  if (!parents.has(category)) return null;
  const seen = new Set<string>();
  let at: string | undefined = category;
  while (at !== undefined && !seen.has(at)) {
    if (at === root) return true;
    seen.add(at);
    at = parents.get(at);
  }
  return false;
}

const NUMBER = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });
/** The units as French writes them: the litre's symbol is a capital (SI), as the catalog's labels
 * write it ("Huile végétale · 5 L"). */
export const UNITS: Readonly<Record<NonNullable<Pack["size"]>["unit"], string>> = {
  g: "g",
  kg: "kg",
  ml: "mL",
  l: "L",
};

/**
 * A pack as one line, from the contract's fields (spec §26: the pack count and the amount in each):
 * "sac de 25 kg", "carton de 12 × 1,5 L", "25 kg", "12 × 1 L", "sac", "12 unités", or "À l’unité"
 * for a single item with nothing more said. Amounts use French decimals; the spaces inside an
 * amount don't break.
 */
export function packText(pack: Pack): string {
  const size = pack.size === undefined ? null : `${NUMBER.format(pack.size.value)}\u00A0${UNITS[pack.size.unit]}`;
  const inner =
    pack.count > 1
      ? size === null
        ? t("catalog.pack.units", { count: pack.count })
        : `${String(pack.count)}\u00A0×\u00A0${size}`
      : size;
  const container = pack.container?.trim() ?? "";
  if (container === "") return inner ?? t("catalog.pack.single");
  return inner === null ? container : t("catalog.pack.inContainer", { container, inner });
}

/** Words compared whatever their spaces and capitals. */
const plain = (text: string): string => text.replace(/\s+/gu, " ").trim().toLocaleLowerCase("fr");

/** The pack to say beside a title (T4): null when the title says it already, as « Riz parfumé · sac de 25 kg » does. */
export const packBeside = (title: string, pack: string): string | null =>
  title.split("·").some((part) => plain(part) === plain(pack)) ? null : pack;

/** The brand to say beside a title: null when the title has it, whole, whatever stands around it. */
export function brandBeside(title: string, brand: string): string | null {
  const [all, word] = [plain(title), plain(brand)];
  const edge = (at: number): boolean => !/[\p{L}\p{N}]/u.test(all.charAt(at));
  for (let at = all.indexOf(word); at !== -1; at = all.indexOf(word, at + 1)) {
    if (edge(at - 1) && edge(at + word.length)) return null;
  }
  return brand;
}

/** The first letter as a capital, for a value that starts a row ("Sac de 25 kg", F33). */
export function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A variant's line under its label, for a choice: its pack, then its specs. */
export function variantLine(variant: VariantBody): string {
  return [packText(variant.pack), ...variant.specs.map((spec) => `${spec.label}\u00A0: ${spec.value}`)].join(
    "\u00A0· ",
  );
}

/** What a pack holds, as the catalog compares two: how many, and how much in each in grams or millilitres. Its
 * container isn't in it: 25 kg are 25 kg in a "sac" or in nothing said. */
function held(pack: Pack): string {
  if (pack.size === undefined) return String(pack.count);
  const { value, unit } = pack.size;
  const base = unit === "kg" || unit === "l" ? value * 1000 : value;
  return [pack.count, unit === "kg" || unit === "g" ? "g" : "ml", Math.round(base * 1000)].join(":");
}

/** A characteristic's value compared whatever its spaces, accents, case and signs ("128 Go", "128go"; "USB-C",
 * "USB C"), but not its figures: 1,5 L is 1.5 L, never 15 L, and 1/2 isn't 12. */
const valueOf = (value: string): string =>
  foldPhrase(value.replace(/(\d)\s(?=\d{3}(?!\d))/gu, "$1").replace(/(\d)[.,](?=\d)/gu, "$1 virgule "))
    .replace(/(\d) (?=\d)/gu, "$1/")
    .replaceAll(" ", "");

/** What two products to merge plainly don't share, in words: a merge can't be undone, and nothing else compares
 * them. A brand, a grade or a characteristic is compared where both state it: a duplicate often lacks it. Two
 * categories say it alone, since characteristics of two categories can't be compared. */
export function differences(source: VariantBody, target: VariantBody): string[] {
  const words: string[] = [];
  const compare = (key: "brand" | "grade", one: string | undefined, other: string | undefined) => {
    if (one === undefined || other === undefined || foldPhrase(one) === foldPhrase(other)) return;
    words.push(t(`catalog.merge.differs.${key}`, { source: one, target: other }));
  };
  const sameCategory = source.category_id === target.category_id;
  if (!sameCategory) words.push(t("catalog.merge.differs.category"));
  compare("brand", source.brand, target.brand);
  compare("grade", source.grade, target.grade);
  if (held(source.pack) !== held(target.pack)) {
    words.push(t("catalog.merge.differs.pack", { source: packText(source.pack), target: packText(target.pack) }));
  }
  for (const spec of sameCategory ? source.specs : []) {
    const other = target.specs.find((one) => one.key === spec.key);
    if (other === undefined || valueOf(spec.value) === valueOf(other.value)) continue;
    words.push(t("catalog.merge.differs.spec", { label: spec.label, source: spec.value, target: other.value }));
  }
  return words;
}

/** F51's checks before a merge: the operator confirms the two references are the same product. They
 * aren't sent to the API, which takes the preview and the reason; Studio sends nothing until all
 * three are ticked. */
export const MERGE_CHECKS = ["brand", "variant", "pack"] as const;
export type MergeCheck = (typeof MERGE_CHECKS)[number];

/** A field a merge still needs: a check, or the reason. */
export type MergeMissing = "checks" | "reason";

/** The merge's body (the contract's PreviewApplication), or what it still lacks. */
export function mergeBody(
  previewId: string,
  checks: readonly string[],
  typed: string,
): { readonly body: { preview_id: string; reason: string } } | { readonly missing: readonly MergeMissing[] } {
  const reason = cleanReason(typed);
  const missing: MergeMissing[] = [];
  if (!MERGE_CHECKS.every((check) => checks.includes(check))) missing.push("checks");
  if (reason === null) missing.push("reason");
  if (missing.length > 0 || reason === null) return { missing };
  return { body: { preview_id: previewId, reason } };
}

/** True for an https URL: the only links from the API Studio opens (a proposal's public photos). */
export { isHttps } from "./verification.ts";
