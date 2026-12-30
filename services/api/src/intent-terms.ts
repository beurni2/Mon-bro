// What a request asks for, checked before it's kept (./intents.ts; spec §4; cat §3.1; ai §5.1; ADR-094; T8, T64, T65):
// the product by catalog identity with its requirements, or the buyer's own words when the catalog doesn't know it; and
// whom it reaches: the shops the predicate admits for the product itself, else the shops of a category, only when the
// buyer said so (`category_id`). Nothing here widens a request by itself.

import type postgres from "postgres";
import { eligibleBranches, type DemandRequirement } from "./authz/eligibility.ts";
import { versionOf, type Kind, type VersionJson } from "./catalog-entries.ts";
import { attributesFit, type ValueInput } from "./catalog-entry-rules.ts";
import type { Refused } from "./pro.ts";

type Tx = postgres.TransactionSql;

export type Condition = "new" | "used" | "either";
export type Source = "explicit" | "confirmed" | "default";

/** A requirement as the contract's RequirementInput sends it. */
export type RequirementInput = ValueInput & { readonly importance: "required" | "preferred"; readonly source: Source };
/** A requirement as a revision keeps it: the predicate's terms (a number's comparison), and its source. */
export type Kept = DemandRequirement & { readonly source: Source };

export interface ProductInput {
  readonly entry_id: string;
  readonly version: number;
}

/** The entry a request names, at the version it names. */
export interface Named {
  readonly entryId: string;
  readonly kind: Kind;
  readonly version: VersionJson;
}

/** What a request asks for: a catalog entry with its requirements, or its buyer's words. */
export type Asked =
  | { readonly named: Named; readonly wanted: null; readonly requirements: readonly Kept[] }
  | { readonly named: null; readonly wanted: string; readonly requirements: readonly [] };

/** What a draft says of it (the contract's termFields). */
export interface AskedInput {
  readonly product?: ProductInput;
  readonly wanted?: string;
  readonly requirements: readonly RequirementInput[];
}

const refused = (param: string): Refused => ({ refusal: "INVALID_REQUEST", facts: { param } });

/**
 * The published entry `product` names at its latest published version (T64): one never published, or
 * archived (a merged variant included: a request names what it became), NOT_FOUND naming `entry_id`, as
 * for none (T7); an older version, INVALID_REQUEST naming `version`, so the buyer reads it again.
 */
export async function namedProduct(tx: Tx, product: ProductInput): Promise<Named | Refused> {
  const [row] = await tx<{ kind: Kind; archived: boolean; published: VersionJson | null }[]>`
    SELECT e.kind, e.archived_at IS NOT NULL AS archived, published.version AS published
    FROM app.catalog_entry e
    LEFT JOIN LATERAL (${versionOf(tx, tx`e.id`, "published")}) published ON true
    WHERE e.id = ${product.entry_id}
  `;
  if (row === undefined || row.archived || row.published === null) {
    return { refusal: "NOT_FOUND", facts: { param: "entry_id" } };
  }
  if (row.published.number !== product.version) return refused("version");
  return { entryId: product.entry_id, kind: row.kind, version: row.published };
}

/**
 * The requirements as the predicate reads them, checked against a version's own schema (cat §3.1): each key once, of the
 * schema's type, a choice among its choices; a number keeps the schema's comparison. Anything else INVALID_REQUEST naming
 * `requirements`.
 */
export function requirementsIn(given: readonly RequirementInput[], schema: VersionJson["schema"]): Kept[] | Refused {
  if (!attributesFit(given, schema)) return refused("requirements");
  return given.map((requirement): Kept => {
    const common = { key: requirement.key, importance: requirement.importance, source: requirement.source };
    if (requirement.type === "number") {
      const attribute = schema.find((each) => each.key === requirement.key);
      if (attribute?.type !== "number") throw new Error("intent-terms: a checked number outside its schema");
      return { type: "number", ...common, value: requirement.value, comparison: attribute.comparison };
    }
    return requirement.type === "choice"
      ? { type: "choice", ...common, value: requirement.value }
      : { type: "boolean", ...common, value: requirement.value };
  });
}

/** An entry with its requirements as a revision keeps them: for a family, every key it requires is there (IntentCreate). */
export function askedOf(named: Named, given: readonly RequirementInput[]): Asked | Refused {
  if (named.kind === "family") {
    const keys = new Set(given.map((requirement) => requirement.key));
    if ((named.version.required_attribute_keys ?? []).some((key) => !keys.has(key))) return refused("requirements");
  }
  const requirements = requirementsIn(given, named.version.schema);
  return "refusal" in requirements ? requirements : { named, wanted: null, requirements };
}

/** The buyer's own words: exactly one of them and a product, and nothing required of a product no schema describes. */
export function wordsOf(wanted: string, given: readonly RequirementInput[]): Asked | Refused {
  return given.length > 0 ? refused("requirements") : { named: null, wanted, requirements: [] };
}

/** What a draft asks for: a product or the buyer's words, never both nor neither (INVALID_REQUEST naming the one to fix). */
export async function askedIn(tx: Tx, terms: AskedInput): Promise<Asked | Refused> {
  if (terms.wanted !== undefined) {
    return terms.product === undefined ? wordsOf(terms.wanted, terms.requirements) : refused("wanted");
  }
  if (terms.product === undefined) return refused("product");
  const named = await namedProduct(tx, terms.product);
  return "refusal" in named ? named : askedOf(named, terms.requirements);
}

// ---- A category's shops (ADR-094).

/** A category as answers name it. */
export interface CategoryRef {
  readonly id: string;
  readonly name: string;
}

/** The categories a named product's request may reach, the narrowest first: its own, then those above it, offered now. */
async function lineOf(tx: Tx, entryId: string): Promise<CategoryRef[]> {
  return tx<CategoryRef[]>`
    WITH RECURSIVE line (id, name, parent_id, steps) AS (
      SELECT c.id::text, c.name, c.parent_id, 0
      FROM app.catalog_entry e JOIN app.category c ON c.id = e.category_id WHERE e.id = ${entryId}
      UNION ALL
      SELECT c.id::text, c.name, c.parent_id, line.steps + 1 FROM line JOIN app.category c ON c.id = line.parent_id
    )
    SELECT line.id, line.name FROM line WHERE app.category_offered(line.id) ORDER BY line.steps
  `;
}

/**
 * The category a request says it may reach, checked: for a product, its own or one above it, else INVALID_REQUEST naming
 * `category_id`; for the buyer's words, any offered one, which they must name (INVALID_REQUEST), one not offered
 * NOT_FOUND. Null for a product's that names none.
 */
export async function categoryIn(tx: Tx, asked: Asked, given: string | undefined): Promise<string | null | Refused> {
  if (asked.named !== null) {
    if (given === undefined) return null;
    return (await lineOf(tx, asked.named.entryId)).some((one) => one.id === given) ? given : refused("category_id");
  }
  if (given === undefined) return refused("category_id");
  const [offered] = await tx`SELECT 1 WHERE app.category_offered(${given})`;
  return offered === undefined ? { refusal: "NOT_FOUND", facts: { param: "category_id" } } : given;
}

/** What the predicate is asked for a request's terms, but for its category. */
export interface Terms {
  readonly asked: Asked;
  readonly condition: Condition;
  readonly zoneIds: readonly string[];
}

const demandOf = (terms: Terms, categoryId: string | null) => ({
  entryId: terms.asked.named?.entryId ?? null,
  categoryId,
  requirements: terms.asked.requirements,
  condition: terms.condition,
  zoneIds: terms.zoneIds,
  open: true,
});

/** Whom a request reaches: the branches, and the category when it's through one that it does. */
export interface Reach {
  readonly branches: readonly string[];
  readonly categoryId: string | null;
}

/**
 * Whom a request reaches now. The shops of the product itself first: while there is one, the category given changes
 * nothing. Only with none does it reach the category's shops, if it names one. `through` is the category a request
 * already reaches: it stays its category while its product does, so an edit never takes it back from shops it was sent to.
 */
export async function reachOf(tx: Tx, terms: Terms, category: string | null, through?: string): Promise<Reach> {
  if (terms.zoneIds.length === 0) return { branches: [], categoryId: null };
  if (through === undefined && terms.asked.named !== null) {
    const branches = await eligibleBranches(tx, demandOf(terms, null));
    if (branches.length > 0 || category === null) return { branches, categoryId: null };
  }
  const reached = category ?? through ?? null;
  return { branches: await eligibleBranches(tx, demandOf(terms, reached)), categoryId: reached };
}

/** The narrowest category of a named product that has shops now for a request nobody has the product of, with their count. */
export async function widerFor(
  tx: Tx,
  terms: Terms,
): Promise<(CategoryRef & { eligible_branches: number }) | undefined> {
  if (terms.asked.named === null || terms.zoneIds.length === 0) return undefined;
  for (const category of await lineOf(tx, terms.asked.named.entryId)) {
    const branches = await eligibleBranches(tx, demandOf(terms, category.id));
    if (branches.length > 0) return { ...category, eligible_branches: branches.length };
  }
  return undefined;
}
