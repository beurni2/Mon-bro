// dev's catalog seed (db/seed/products.sql; docs/plans/stage-1-catalog.md, "dev"; T60): it applies
// after geography.sql as `ops seed` applies them, twice without change, and holds the contract's six
// fixture variants (searchVariants' example "all") by their ids, labels, products and categories, so
// the app's fixtures and `dev` name the same products. The forms the database compares (name_key,
// equivalence_key, search_text) are the API's own (services/api/src/catalog-text.ts), or a search or
// a proposal on `dev` would miss them. Applied in a transaction rolled back, so it leaves nothing.
import { join } from "node:path";
import {
  attributesFit,
  contentOf,
  draftAllowed,
  equivalenceKey,
  failedChecks,
  fixedBy,
  fold,
  kindProblem,
  requiredKeysFit,
  requiredStated,
  runChecks,
  sameFamilyName,
  sameVariant,
  searchText,
  valueDisplay,
  versionOf,
  type Attribute,
  type Content,
  type VariantFacts,
  type VersionJson,
} from "@monbro/api/testing";
import { CatalogAttribute, CatalogFamilyCreate, CatalogVariantCreate, CategorySchemaDraft } from "@monbro/contracts";
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { applySeed, readSeeds } from "@monbro/ops";
import type { TransactionSql } from "postgres";
import Schema from "typebox/schema";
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
  entry_version: number;
  version: VersionJson;
}

/** The request Studio sends to make the entry as a draft (CatalogFamilyCreate, CatalogVariantCreate), from its content. */
function createBody(entry: Entry, content: Content): Record<string, unknown> {
  const image = { source: "placeholder" };
  if (entry.kind === "family") {
    return {
      category_id: entry.category_id,
      title: content.title,
      attributes: content.attributes,
      required_attribute_keys: content.required_attribute_keys ?? [],
      aliases: content.aliases,
      image,
    };
  }
  return {
    family_id: entry.family_id,
    title: content.title,
    ...(content.brand === undefined ? {} : { brand: content.brand }),
    ...(content.model === undefined ? {} : { model: content.model }),
    ...(content.grade === undefined ? {} : { grade: content.grade }),
    ...(content.gtin === undefined ? {} : { gtin: content.gtin }),
    generic: content.generic,
    pack: content.pack,
    attributes: content.attributes,
    conditions: content.conditions,
    aliases: content.aliases,
    image,
  };
}

const familyCreate = Schema.Compile(CatalogFamilyCreate);
const variantCreate = Schema.Compile(CatalogVariantCreate);
const schemaDraft = Schema.Compile(CategorySchemaDraft);
const attributeRead = Schema.Compile(CatalogAttribute);

describe("dev's synthetic catalog (part 4b)", () => {
  it("publishes each entry as a first publication would, every check passing, and runs again unchanged", async () => {
    const files = await readSeeds(join(ROOT, "db", "seed"));
    // After products.sql, by name; synthetic_shops.sql, which registers its variants, after it.
    const names = files.map((file) => file.name);
    expect(names.indexOf("products.sql")).toBeLessThan(names.indexOf("synthetic_catalog.sql"));
    expect(names.indexOf("synthetic_catalog.sql")).toBeLessThan(names.indexOf("synthetic_shops.sql"));
    await rolledBack(sql, async (tx) => {
      for (const file of files) await tx.savepoint((sp) => applySeed(sp, file));
      // Every published entry not archived, by id: the seed's are checked against all of them.
      const all = await tx<Entry[]>`
        SELECT e.id, e.kind, e.category_id, e.family_id, e.version AS entry_version, p.version
        FROM app.catalog_entry e
        CROSS JOIN LATERAL (${versionOf(tx, tx`e.id`, "published")}) p
        WHERE e.archived_at IS NULL
        ORDER BY e.id`;
      const byId = new Map(all.map((entry) => [entry.id, entry]));
      const seeded = all.filter((entry) => entry.id.includes("_seed_"));
      expect(seeded.filter((entry) => entry.kind === "family")).toHaveLength(7);
      expect(seeded.filter((entry) => entry.kind === "variant")).toHaveLength(14);
      // Each variant allows new alone but the Kivora, which synthetic_shops.sql's used-only shop registers.
      const used = seeded.filter((entry) => contentOf(entry.version).conditions?.includes("used") === true);
      expect(used.map((entry) => entry.id)).toEqual(["var_seed_kivora_43_wifi"]);

      // Each seeded category's schema as Studio saves and publishes one: the contract's draft and its
      // read, each key once, version 1 published, and the category's version raised by it.
      const categories = await tx<{ id: string; version: number; numbers: number[]; attributes: Attribute[] }[]>`
        SELECT c.id, c.version,
               ARRAY(SELECT s.number FROM app.category_schema s WHERE s.category_id = c.id ORDER BY s.number) AS numbers,
               (SELECT s.attributes FROM app.category_schema s WHERE s.category_id = c.id AND s.state = 'published')
                 AS attributes
        FROM app.category c
        WHERE c.id IN (SELECT category_id FROM app.catalog_entry WHERE id LIKE ${SEEDED})
        ORDER BY c.id`;
      expect(categories).toHaveLength(6);
      for (const category of categories) {
        expect({ version: category.version, numbers: category.numbers }, category.id).toEqual({
          version: 2,
          numbers: [1],
        });
        expect(schemaDraft.Check({ attributes: category.attributes }), category.id).toBe(true);
        expect(draftAllowed(category.attributes, fixedBy([])), category.id).toBe(true);
        for (const attribute of category.attributes) {
          expect(attributeRead.Check(attribute), `${category.id} ${attribute.key}`).toBe(true);
        }
      }
      // Each attribute type at least once, and a generic variant stating a required choice (FQ53).
      const types = new Set(categories.flatMap((category) => category.attributes.map((attribute) => attribute.type)));
      expect([...types].sort()).toEqual(["boolean", "choice", "number"]);

      for (const entry of seeded) {
        const content = contentOf(entry.version);
        const schema = entry.version.schema;
        // As Studio would make it: the contract's request, then the save rules createCatalogFamily and
        // createCatalogVariant apply (FQ53's exact or generic; each value of the schema it follows).
        const body = createBody(entry, content);
        expect((entry.kind === "family" ? familyCreate : variantCreate).Check(body), entry.id).toBe(true);
        expect(attributesFit(content.attributes, schema), entry.id).toBe(true);
        if (entry.kind === "family") {
          expect(requiredKeysFit(content.required_attribute_keys ?? [], schema), entry.id).toBe(true);
        } else {
          expect(kindProblem(content), entry.id).toBeNull();
          if (content.generic === true) expect(requiredStated(content.attributes, schema), entry.id).toBe(true);
        }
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
            specs: schema.flatMap((attribute) => {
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
          });
          expect({ brand: row.brand, grade: row.grade }, entry.id).toEqual({
            brand: content.brand ?? null,
            grade: content.grade ?? null,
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
          followed: { number: entry.version.schema_version, attributes: schema },
          latest: latest?.number ?? null,
          placeholderAllowed: true,
          // The seed's entries show `dev`'s placeholder: no library image (FQ56).
          imageAllowed: false,
          family: family === null ? null : { published: contentOf(family.version), archived: false },
          firstPublication: true,
          duplicates,
          refusedByStageOne,
          notDuplicates: new Set(),
        });
        expect(failedChecks(results), entry.id).toEqual([]);
        expect(entry.version, entry.id).toMatchObject({ number: 1, placeholder: true, image_id: null });
        // Its version raised by the publication, as catalog-publish.ts raises it.
        expect(entry.entry_version, entry.id).toBe(2);
      }

      // In the search's index, and each seeded category offered under its parent.
      const indexed = await tx<{ n: number }[]>`
        SELECT count(*)::int AS n FROM app.catalog_search WHERE entry_id LIKE ${SEEDED}`;
      expect(indexed[0]?.n).toBe(21);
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
        { id: "sht_seed_electronique", categories: ["cat_electronique"] },
        { id: "sht_seed_quincaillerie", categories: ["cat_materiaux"] },
      ]);

      // Again, unchanged: no new version, schema, row or type, and no version raised again.
      const snapshot = () => tx`
        SELECT (SELECT count(*)::int FROM app.catalog_version WHERE entry_id LIKE ${SEEDED}) AS versions,
               (SELECT sum(version)::int FROM app.catalog_entry WHERE id LIKE ${SEEDED}) AS entry_versions,
               (SELECT count(*)::int FROM app.category_schema WHERE category_id IN
                  (SELECT category_id FROM app.catalog_entry WHERE id LIKE ${SEEDED})) AS schemas,
               (SELECT sum(version)::int FROM app.category WHERE id IN
                  (SELECT category_id FROM app.catalog_entry WHERE id LIKE ${SEEDED})) AS category_versions,
               (SELECT count(*)::int FROM app.variant WHERE id LIKE ${SEEDED}) AS variants,
               (SELECT count(*)::int FROM app.shop_type_category WHERE shop_type_id LIKE 'sht\\_seed\\_%') AS shown,
               (SELECT pg_catalog.md5(pg_catalog.string_agg(s::text, ',' ORDER BY s.entry_id))
                FROM app.catalog_search s WHERE s.entry_id LIKE ${SEEDED}) AS index`;
      const before = await snapshot();
      for (const file of files) await tx.savepoint((sp) => applySeed(sp, file));
      expect(await snapshot()).toEqual(before);
    });
  });

  // What the seed would make, already there under another id (Studio's, on `dev`): the seed refuses
  // with its guard's SQLSTATE before its first write. `ops seed` runs the file in its own transaction,
  // so a refusal there leaves nothing of it either way; these prove the guard sees each clash, which
  // the Stage 1 inserts would otherwise pass over or fail on with another code.
  const clashes: { name: string; plant: (tx: TransactionSql, seededKey: string) => Promise<unknown> }[] = [
    {
      name: "a category of its name under its parent",
      plant: (tx) => tx`
        INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
        VALUES ('cat_studio_riz', 'RIZ', 'cat_alimentation', true, now(), now())`,
    },
    {
      name: "a Stage 1 product of a family's name in its category",
      plant: async (tx) => {
        await tx`
          INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
          VALUES ('cat_riz', 'Riz', 'cat_alimentation', true, now(), now())`;
        await tx`
          INSERT INTO app.product (id, category_id, name, name_key, created_at)
          VALUES ('prd_studio_riz', 'cat_riz', 'RIZ BRISÉ', 'riz brise', now())`;
      },
    },
    {
      name: "an active Stage 1 variant with a variant's label",
      plant: (tx) => tx`
        INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status,
                                 version, created_at, updated_at)
        SELECT 'var_studio_riz', p.id, 'Riz brisé · sac de 25 kg', 1, '[]', 'planted', 'planted', 'active', 1, now(), now()
        FROM app.product p ORDER BY p.id LIMIT 1`,
    },
    {
      name: "a Stage 1 variant with a variant's equivalence key",
      plant: (tx, seededKey) => tx`
        INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status,
                                 version, created_at, updated_at)
        SELECT 'var_studio_riz', p.id, 'Riz de Studio', 1, '[]', ${seededKey}, 'planted', 'active', 1, now(), now()
        FROM app.product p ORDER BY p.id LIMIT 1`,
    },
  ];

  for (const clash of clashes) {
    it(`refuses before writing when ${clash.name} is already there under another id`, async () => {
      const files = await readSeeds(join(ROOT, "db", "seed"));
      const seed = files.find((file) => file.name === "synthetic_catalog.sql");
      if (seed === undefined) throw new Error("seed: no synthetic_catalog.sql");
      // The 25 kg rice's key, as the seed writes it, read in a transaction undone.
      const seededKey = await rolledBack(sql, async (tx) => {
        for (const file of files) await tx.savepoint((sp) => applySeed(sp, file));
        const [row] = await tx<{ key: string }[]>`
          SELECT equivalence_key AS key FROM app.variant WHERE id = 'var_seed_riz_brise_25kg'`;
        return row?.key ?? "";
      });
      expect(seededKey).not.toBe("");
      await rolledBack(sql, async (tx) => {
        // The files before it alone: synthetic_shops.sql, after it, registers its variants.
        for (const file of files.slice(0, files.indexOf(seed))) await tx.savepoint((sp) => applySeed(sp, file));
        await clash.plant(tx, seededKey);
        await expect(tx.savepoint((sp) => applySeed(sp, seed))).rejects.toThrow(
          /synthetic_catalog\.sql failed: SQLSTATE 42710/u,
        );
      });
    });
  }
});
