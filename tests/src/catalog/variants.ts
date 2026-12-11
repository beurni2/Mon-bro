// The catalog tests' own variants (docs/plans/stage-1-catalog.md, "Tests first"): planted directly,
// as an accept or the seed writes them, with the API's own folded forms, in the files' own
// categories, so each file reads only what it made (../geography/places.ts removes them). Each is
// adopted into the catalog as they adopt theirs (db/migrations/0015 `app.adopt_catalog_variant`;
// ADR-044), so its category needs a published schema, or none at all (version 1 is then made from
// the specs); `adopt: false` leaves it out, as the migration leaves out a category whose schema
// versions are all drafts.
import { equivalenceKey, fold, searchText, variantLabel, type VariantFacts } from "@monbro/api/testing";
import type { Kit } from "../identity/kit.ts";
import { AT, uid } from "../geography/places.ts";

export interface Planted {
  readonly id: string;
  readonly productId: string;
  readonly label: string;
}

/** A product in `categoryId` with one variant per `facts`, active unless `status` says otherwise. */
export async function plantVariant(
  kit: Kit,
  categoryId: string,
  facts: VariantFacts,
  options: {
    status?: "active" | "archived" | "merged";
    mergedInto?: string;
    productId?: string;
    label?: string;
    adopt?: boolean;
  } = {},
): Promise<Planted> {
  const productId = options.productId ?? uid("prd");
  if (options.productId === undefined) {
    await kit.sql`
      INSERT INTO app.product (id, category_id, name, name_key, created_at)
      VALUES (${productId}, ${categoryId}, ${facts.productName}, ${fold(facts.productName)}, ${AT})`;
  }
  const id = uid("var");
  const label = options.label ?? variantLabel(facts);
  const size = facts.pack.size;
  await kit.sql`
    INSERT INTO app.variant (id, product_id, label, brand, grade, pack_count, pack_container, size_value, size_unit,
                             specs, equivalence_key, search_text, status, merged_into, version, created_at, updated_at)
    VALUES (${id}, ${productId}, ${label}, ${facts.brand ?? null}, ${facts.grade ?? null}, ${facts.pack.count},
            ${facts.pack.container ?? null}, ${size === undefined ? null : String(size.value)}::numeric,
            ${size?.unit ?? null}, ${kit.sql.json(facts.specs.map((spec) => ({ ...spec })))}, ${equivalenceKey(facts)},
            ${searchText(facts, label)}, ${options.status ?? "active"}, ${options.mergedInto ?? null}, 1, ${AT}, ${AT})`;
  if (options.adopt !== false) await kit.sql`SELECT app.adopt_catalog_variant(${id}, ${AT}::timestamptz, NULL)`;
  return { id, productId, label };
}
