// The checks before a catalog entry is published (cat §3.2; the contract's CatalogCheckName,
// previewCatalogPublish and publishCatalogEntry; T64; docs/plans/stage-2-catalog.md section 3.1).
// Pure: ./catalog-publish.ts reads the draft, its schema versions, its family and its probable
// duplicates (inside the publication's locks, the category's among them, so two publications in one
// category take turns and what it checks is what it publishes), and these decide, in the contract's
// order:
//   - `schema`: the draft follows its category's latest published schema version;
//   - `required_attributes`: a variant states every attribute its schema version requires, and every
//     key its family's published version, or its draft while it has none, requires of its variants (a
//     family passes);
//   - `image`: an approved image of the library allowed on the entry (representative, or exact for
//     the entry itself: ADR-046; T71), or `dev`'s labelled placeholder (FQ19, FQ56);
//   - `duplicates`: every probable duplicate named by the operator as checked and different, and
//     nothing Stage 1's own rows refuse;
//   - `conditions`: a variant allows at least one condition (a family passes);
//   - `family`: a variant's family is published, and the variant states each attribute the family
//     states, with the family's value; a variant's first publication also needs its family not
//     archived, since an archive stops new activity (cat §2.3; FQ78), while a variant already
//     published may still publish a correction (a family passes).

import type { Attribute } from "./category-schema.ts";
import { requiredStated, samePack, sameValue, type Content } from "./catalog-entry-rules.ts";
import { fold } from "./catalog-text.ts";

/** The checks, in the contract's CatalogCheckName order: CATALOG_CHECKS_FAILED names them so. */
export const CHECKS = ["schema", "required_attributes", "image", "duplicates", "conditions", "family"] as const;
export type CheckName = (typeof CHECKS)[number];

/** What the checks read about one entry's draft. */
export interface CheckFacts {
  readonly kind: "family" | "variant";
  readonly draft: Content;
  /** The schema version the draft follows. */
  readonly followed: { readonly number: number; readonly attributes: readonly Attribute[] };
  /** The category's latest published schema version's number, or null for none. */
  readonly latest: number | null;
  /** Whether `dev`'s placeholder may stand for an image here (`MONBRO_ENV` is `dev`; FQ56). */
  readonly placeholderAllowed: boolean;
  /**
   * Whether the library image the draft names is allowed on the entry now: approved, representative
   * or exact for this entry (../catalog-images.ts `imageAllowed`); false for a draft naming none.
   */
  readonly imageAllowed: boolean;
  /** A variant's family (null for a family, or a variant whose family isn't there). */
  readonly family: FamilyFacts | null;
  /** Whether the entry has no published version yet: this is its first publication. */
  readonly firstPublication: boolean;
  /** The probable duplicates' ids (published, not archived, of the same kind and category). */
  readonly duplicates: readonly string[];
  /** Whether Stage 1's rows refuse the entry, whatever the operator says (`stageOneRefusal`). */
  readonly refusedByStageOne: boolean;
  /** The probable duplicates the operator checked and found different (none for a preview). */
  readonly notDuplicates: ReadonlySet<string>;
}

export interface CheckResult {
  readonly check: CheckName;
  readonly passed: boolean;
}

/**
 * A variant's family as the checks read it: its latest published version (null for none), its archive, and its draft,
 * read only while it has no published version, for what it will require of its variants once published.
 */
export interface FamilyFacts {
  readonly published: Content | null;
  readonly draft?: Content | null;
  readonly archived: boolean;
}

/** Whether a variant states every key its family requires of its variants: its published version, else its draft. */
export function familyKeysStated(variant: Content, family: FamilyFacts | null): boolean {
  const stated = new Set(variant.attributes.map((value) => value.key));
  return ((family?.published ?? family?.draft)?.required_attribute_keys ?? []).every((key) => stated.has(key));
}

/**
 * Whether a variant agrees with its family: the family is published, and the variant states each
 * attribute the family's published version states, with its value. Whether the family is archived is
 * the caller's to weigh (the check `family`, Studio's accept).
 */
export function familyAgrees(variant: Content, family: FamilyFacts | null): boolean {
  const published = family?.published ?? null;
  if (published === null) return false;
  const stated = new Map(variant.attributes.map((value) => [value.key, value]));
  return published.attributes.every((value) => {
    const own = stated.get(value.key);
    return own !== undefined && sameValue(own, value);
  });
}

function passes(check: CheckName, facts: CheckFacts): boolean {
  const { draft } = facts;
  const variant = facts.kind === "variant";
  switch (check) {
    case "schema":
      return facts.latest !== null && facts.followed.number === facts.latest;
    case "required_attributes":
      return (
        !variant ||
        (requiredStated(draft.attributes, facts.followed.attributes) && familyKeysStated(draft, facts.family))
      );
    case "image":
      return facts.imageAllowed || (draft.placeholder && facts.placeholderAllowed);
    case "duplicates":
      return !facts.refusedByStageOne && facts.duplicates.every((id) => facts.notDuplicates.has(id));
    case "conditions":
      return !variant || (draft.conditions?.length ?? 0) >= 1;
    case "family":
      return (
        !variant || (familyAgrees(draft, facts.family) && !(facts.firstPublication && facts.family?.archived === true))
      );
  }
}

/** Each check with its result, in the contract's order. */
export function runChecks(facts: CheckFacts): CheckResult[] {
  return CHECKS.map((check) => ({ check, passed: passes(check, facts) }));
}

/** The checks that failed, in the contract's order (CATALOG_CHECKS_FAILED's `failed_checks`). */
export function failedChecks(results: readonly CheckResult[]): CheckName[] {
  return results.filter((result) => !result.passed).map((result) => result.check);
}

/** A family's names as the duplicates check compares them: its title and aliases, folded, each once. */
export function familyNames(content: Content): string[] {
  return [...new Set([content.title, ...content.aliases].map(fold).filter((name) => name !== ""))];
}

/** Whether two families are probable duplicates: a folded title or alias of one is one of the other's. */
export function sameFamilyName(a: Content, b: Content): boolean {
  const names = new Set(familyNames(a));
  return familyNames(b).some((name) => names.has(name));
}

/** A brand, model or grade as the duplicates check compares it: folded, without its spaces ("43-EX1" is "43ex1"). */
export const squeezed = (text: string | undefined): string => fold(text ?? "").replaceAll(" ", "");

/**
 * Whether two variants are probable duplicates by exact attributes (cat §3.2, §3.3): the same brand
 * and grade, folded and without their spaces; the same model, or no model on one side (Stage 1's
 * carried-over variants have none, FQ77); both generic or both exact; the same pack (its count and
 * its size in base units; the container's name apart, as in Stage 1's equivalence key); and each
 * attribute both state with the same value (a carried-over variant often states fewer). The title and
 * the aliases don't count. It proposes; the operator decides (`not_duplicate_ids`) or Studio merges.
 */
export function sameVariant(a: Content, b: Content): boolean {
  for (const field of ["brand", "grade"] as const) {
    if (squeezed(a[field]) !== squeezed(b[field])) return false;
  }
  if (a.model !== undefined && b.model !== undefined && squeezed(a.model) !== squeezed(b.model)) return false;
  if ((a.generic === true) !== (b.generic === true)) return false;
  if (!samePack(a.pack, b.pack)) return false;
  const stated = new Map(a.attributes.map((value) => [value.key, value]));
  return b.attributes.every((value) => {
    const own = stated.get(value.key);
    return own === undefined || sameValue(own, value);
  });
}
