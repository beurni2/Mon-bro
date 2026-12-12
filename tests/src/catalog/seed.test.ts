// dev's catalog seed (db/seed/products.sql; docs/plans/stage-1-catalog.md, "dev"; T60): it applies
// after geography.sql as `ops seed` applies them, twice without change, and holds the contract's six
// fixture variants (searchVariants' example "all") by their ids, labels, products and categories, so
// the app's fixtures and `dev` name the same products. The forms the database compares (name_key,
// equivalence_key, search_text) are the API's own (services/api/src/catalog-text.ts), or a search or
// a proposal on `dev` would miss them. Applied in a transaction rolled back, so it leaves nothing.
import { join } from "node:path";
import {
  contentOf,
  equivalenceKey,
  failedChecks,
  fold,
  runChecks,
  sameFamilyName,
  sameVariant,
  searchText,
  valueDisplay,
  versionOf,
  type VariantFacts,
  type VersionJson,
} from "@monbro/api/testing";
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

/** The seed's own entries: their ids carry `_seed_` (db/seed/synthetic_catalog.sql). */
const SEEDED = "%\\_seed\\_%";

interface Entry {
  id: string;
  kind: "family" | "variant";
  category_id: string;
  family_id: string | null;
  version: VersionJson;
}

describe("dev's synthetic catalog (part 4b)", () => {
  it("publishes each entry as a first publication would, every check passing, and runs again unchanged", async () => {
    const files = await readSeeds(join(ROOT, "db", "seed"));
    expect(files.map((file) => file.name).at(-1)).toBe("synthetic_catalog.sql");
    await rolledBack(sql, async (tx) => {
      for (const file of files) await tx.savepoint((sp) => applySeed(sp, file));
      // Every published entry not archived, by id: the seed's are checked against all of them.
      const all = await tx<Entry[]>`
        SELECT e.id, e.kind, e.category_id, e.family_id, p.version
        FROM app.catalog_entry e
        CROSS JOIN LATERAL (${versionOf(tx, tx`e.id`, "published")}) p
        WHERE e.archived_at IS NULL
        ORDER BY e.id`;
      const byId = new Map(all.map((entry) => [entry.id, entry]));
      const seeded = all.filter((entry) => entry.id.includes("_seed_"));
      expect(seeded.filter((entry) => entry.kind === "family")).toHaveLength(7);
      expect(seeded.filter((entry) => entry.kind === "variant")).toHaveLength(13);

      for (const entry of seeded) {
        const content = contentOf(entry.version);
        const [latest] = await tx<{ number: number }[]>`
          SELECT max(number)::int AS number FROM app.category_schema
          WHERE category_id = ${entry.category_id} AND state = 'published'`;
        const family = entry.family_id === null ? null : (byId.get(entry.family_id) ?? null);
        // Probable duplicates as the publication finds them: published, not archived, same kind and category.
        const duplicates = all
          .filter((other) => other.id !== entry.id && other.kind === entry.kind)
          .filter((other) => other.category_id === entry.category_id)
          .filter((other) =>
            entry.kind === "family"
              ? sameFamilyName(content, contentOf(other.version))
              : sameVariant(content, contentOf(other.version)),
          )
          .map((other) => other.id);
        // Stage 1's rows: the entry's own, as a first publication writes them, and none other in its way.
        let refusedByStageOne: boolean;
        if (entry.kind === "family") {
          const [product] = await tx<{ category_id: string; name: string; name_key: string }[]>`
            SELECT category_id, name, name_key FROM app.product WHERE id = ${entry.id}`;
          expect(product, entry.id).toEqual({
            category_id: entry.category_id,
            name: content.title,
            name_key: fold(content.title),
          });
          const others = await tx`
            SELECT 1 FROM app.product WHERE category_id = ${entry.category_id} AND name_key = ${fold(content.title)}
              AND id <> ${entry.id}`;
          refusedByStageOne = others.length > 0 || fold(content.title) === "";
        } else {
          const [product] = await tx<
            { name: string }[]
          >`SELECT name FROM app.product WHERE id = ${entry.family_id ?? ""}`;
          const facts: VariantFacts = {
            productName: product?.name ?? "",
            brand: content.brand,
            model: content.model,
            grade: content.grade,
            pack: content.pack ?? { count: 0 },
            specs: entry.version.schema.flatMap((attribute) => {
              const value = content.attributes.find((each) => each.key === attribute.key);
              return value === undefined
                ? []
                : [{ key: value.key, label: attribute.label, value: valueDisplay(attribute, value) }];
            }),
          };
          const [row] = await tx<Row[]>`
            SELECT v.id, v.label, v.product_id, p.name AS product_name, p.name_key, p.category_id, v.brand, v.grade,
                   v.pack_count, v.pack_container, v.size_value::text AS size_value, v.size_unit, v.specs,
                   v.equivalence_key, v.search_text, v.status, v.merged_into, v.version
            FROM app.variant v JOIN app.product p ON p.id = v.product_id WHERE v.id = ${entry.id}`;
          expect(row, entry.id).toBeDefined();
          if (row === undefined) continue;
          expect(asVariant(row), entry.id).toMatchObject({
            label: content.title,
            product_id: entry.family_id,
            category_id: entry.category_id,
            pack: facts.pack,
            specs: facts.specs,
            status: "active",
            version: 1,
            ...(content.brand === undefined ? {} : { brand: content.brand }),
          });
          expect(row.equivalence_key, entry.id).toBe(equivalenceKey(facts));
          expect(row.search_text, entry.id).toBe(searchText(facts, content.title));
          const others = await tx`
            SELECT 1 FROM app.variant
            WHERE (equivalence_key = ${row.equivalence_key} OR (label = ${row.label} AND status = 'active'))
              AND id <> ${entry.id}`;
          refusedByStageOne = others.length > 0;
        }
        const results = runChecks({
          kind: entry.kind,
          draft: content,
          followed: { number: entry.version.schema_version, attributes: entry.version.schema },
          latest: latest?.number ?? null,
          placeholderAllowed: true,
          family: family === null ? null : { published: contentOf(family.version), archived: false },
          firstPublication: true,
          duplicates,
          refusedByStageOne,
          notDuplicates: new Set(),
        });
        expect(failedChecks(results), entry.id).toEqual([]);
        expect(entry.version, entry.id).toMatchObject({ number: 1, placeholder: true, image_id: null });
      }

      // In the search's index, and each seeded category offered under its parent.
      const indexed = await tx<{ n: number }[]>`
        SELECT count(*)::int AS n FROM app.catalog_search WHERE entry_id LIKE ${SEEDED}`;
      expect(indexed[0]?.n).toBe(20);
      const closed = await tx`
        SELECT id FROM app.category
        WHERE id IN (SELECT category_id FROM app.catalog_entry WHERE id LIKE ${SEEDED}) AND NOT app.category_offered(id)`;
      expect(closed).toEqual([]);
      // The shop types show only the seed's and the seeds' categories.
      const shown = await tx<{ id: string; categories: string[] }[]>`
        SELECT t.id, ARRAY(SELECT c.category_id FROM app.shop_type_category c WHERE c.shop_type_id = t.id
                           ORDER BY c.category_id) AS categories
        FROM app.shop_type t WHERE t.id LIKE 'sht\\_seed\\_%' ORDER BY t.id`;
      expect(shown).toEqual([
        { id: "sht_seed_alimentation", categories: ["cat_alimentation"] },
        { id: "sht_seed_electromenager", categories: ["cat_electromenager"] },
        { id: "sht_seed_electronique", categories: ["cat_telephones", "cat_televiseurs"] },
        { id: "sht_seed_quincaillerie", categories: ["cat_materiaux"] },
      ]);

      // Again, unchanged: no new version, schema, row or type.
      const snapshot = () => tx`
        SELECT (SELECT count(*)::int FROM app.catalog_version WHERE entry_id LIKE ${SEEDED}) AS versions,
               (SELECT count(*)::int FROM app.category_schema WHERE category_id IN
                  (SELECT category_id FROM app.catalog_entry WHERE id LIKE ${SEEDED})) AS schemas,
               (SELECT count(*)::int FROM app.variant WHERE id LIKE ${SEEDED}) AS variants,
               (SELECT count(*)::int FROM app.shop_type_category WHERE shop_type_id LIKE 'sht\\_seed\\_%') AS shown,
               (SELECT pg_catalog.md5(pg_catalog.string_agg(s::text, ',' ORDER BY s.entry_id))
                FROM app.catalog_search s WHERE s.entry_id LIKE ${SEEDED}) AS index`;
      const before = await snapshot();
      for (const file of files) await tx.savepoint((sp) => applySeed(sp, file));
      expect(await snapshot()).toEqual(before);
    });
  });

  it("stops before writing anything when one of its categories was made under another id", async () => {
    const files = await readSeeds(join(ROOT, "db", "seed"));
    const seed = files.find((file) => file.name === "synthetic_catalog.sql");
    if (seed === undefined) throw new Error("seed: no synthetic_catalog.sql");
    await rolledBack(sql, async (tx) => {
      for (const file of files.filter((each) => each !== seed)) await tx.savepoint((sp) => applySeed(sp, file));
      await tx`
        INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
        VALUES ('cat_studio_riz', 'RIZ', 'cat_alimentation', true, now(), now())`;
      await expect(tx.savepoint((sp) => applySeed(sp, seed))).rejects.toThrow(
        /synthetic_catalog\.sql failed: SQLSTATE 42710/u,
      );
      const written = await tx`SELECT 1 FROM app.catalog_entry WHERE id LIKE ${SEEDED}`;
      expect(written).toHaveLength(0);
    });
  });
});
