// dev's catalog seed (db/seed/products.sql; docs/plans/stage-1-catalog.md, "dev"; T60): it applies
// after geography.sql as `ops seed` applies them, twice without change, and holds the contract's six
// fixture variants (searchVariants' example "all") by their ids, labels, products and categories, so
// the app's fixtures and `dev` name the same products. The forms the database compares (name_key,
// equivalence_key, search_text) are the API's own (services/api/src/catalog-text.ts), or a search or
// a proposal on `dev` would miss them. Applied in a transaction rolled back, so it leaves nothing.
import { join } from "node:path";
import { equivalenceKey, fold, searchText, type VariantFacts } from "@monbro/api/testing";
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { applySeed, readSeeds } from "@monbro/ops";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, ROOT } from "../database.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

interface Variant {
  id: string;
  label: string;
  product_id: string;
  product_name: string;
  category_id: string;
  brand?: string;
  grade?: string;
  pack: VariantFacts["pack"];
  specs: VariantFacts["specs"];
  status: string;
  version: number;
}

interface Row {
  id: string;
  label: string;
  product_id: string;
  product_name: string;
  name_key: string;
  category_id: string;
  brand: string | null;
  grade: string | null;
  pack_count: number;
  pack_container: string | null;
  size_value: string | null;
  size_unit: "g" | "kg" | "ml" | "l" | null;
  specs: Variant["specs"];
  equivalence_key: string;
  search_text: string;
  status: string;
  merged_into: string | null;
  version: number;
}

function fixtures(): Variant[] {
  const paths = openapi.paths as unknown as Record<
    string,
    {
      get: {
        responses: {
          200: { content: { "application/json": { examples: Record<string, { value: { items: Variant[] } }> } } };
        };
      };
    }
  >;
  const items =
    paths["/v1/catalog/variants"]?.get.responses[200].content["application/json"].examples["all"]?.value.items;
  if (!items) throw new Error("seed: openapi.json has no example all at /v1/catalog/variants");
  return items;
}

/** A seeded row as the contract's Variant has it (the shape catalog.ts variantOf answers). */
function asVariant(row: Row): Variant {
  return {
    id: row.id,
    label: row.label,
    product_id: row.product_id,
    product_name: row.product_name,
    category_id: row.category_id,
    ...(row.brand === null ? {} : { brand: row.brand }),
    ...(row.grade === null ? {} : { grade: row.grade }),
    pack: {
      count: row.pack_count,
      ...(row.pack_container === null ? {} : { container: row.pack_container }),
      ...(row.size_value === null || row.size_unit === null
        ? {}
        : { size: { value: Number(row.size_value), unit: row.size_unit } }),
    },
    specs: row.specs,
    status: row.status,
    version: row.version,
  };
}

function factsOf(variant: Variant): VariantFacts {
  return {
    productName: variant.product_name,
    brand: variant.brand,
    grade: variant.grade,
    pack: variant.pack,
    specs: variant.specs,
  };
}

describe("dev's catalog seed", () => {
  it("adds the contract's six fixture variants with the API's folded forms, and runs again unchanged", async () => {
    const files = await readSeeds(join(ROOT, "db", "seed"));
    const expected = fixtures();
    expect(expected).toHaveLength(6);
    await rolledBack(sql, async (tx) => {
      for (const file of files) await tx.savepoint((sp) => applySeed(sp, file));
      const read = () => tx<Row[]>`
        SELECT v.id, v.label, v.product_id, p.name AS product_name, p.name_key, p.category_id, v.brand, v.grade,
               v.pack_count, v.pack_container, v.size_value::text AS size_value, v.size_unit, v.specs,
               v.equivalence_key, v.search_text, v.status, v.merged_into, v.version
        FROM app.variant v JOIN app.product p ON p.id = v.product_id
        WHERE v.id = ANY(${expected.map((variant) => variant.id)})
        ORDER BY v.id`;
      const first = await read();
      const byId = [...expected].sort((a, b) => (a.id < b.id ? -1 : 1));
      expect(first.map(asVariant)).toEqual(byId);
      for (const row of first) {
        const variant = asVariant(row);
        expect(row.name_key, row.id).toBe(fold(row.product_name));
        expect(row.equivalence_key, row.id).toBe(equivalenceKey(factsOf(variant)));
        expect(row.search_text, row.id).toBe(searchText(factsOf(variant), row.label));
        expect(row.merged_into, row.id).toBeNull();
      }
      // The categories they sit in are the seed's own, open for proposals and search.
      const categories = await tx<{ id: string }[]>`
        SELECT id FROM app.category WHERE id = ANY(${first.map((row) => row.category_id)}) AND active`;
      expect(new Set(categories.map((category) => category.id))).toEqual(new Set(first.map((row) => row.category_id)));

      for (const file of files) await tx.savepoint((sp) => applySeed(sp, file));
      expect(await read()).toEqual(first);
    });
  });
});
