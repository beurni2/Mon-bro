// Catalog entries and their versions hold the shapes db/migrations/0015_catalog_entries.sql gives
// them, whatever the API sends (cat §2, §11; spec §26; S02; ADR-044; T59, T64): an entry keeps its
// kind, category and family, its version never goes back and its archive is never undone; a
// variant's family is a family of its category; a version is born a draft, numbered one more than
// the last, one draft at a time, published or discarded as it was saved, then never changed, and
// never deleted; it follows a published version of its category's schema and holds only its kind's
// fields. Stage 1's catalog is carried over by `app.adopt_catalog_variant`, the migration's and the
// accept's. Each test writes its own rows, with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-02T09:40:00Z";
const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
const FOREIGN_KEY = "23503";
const REQUEST = `req_${"c".repeat(22)}`;

const id = (prefix: string) => randomId(prefix);

const SCREEN = {
  type: "number",
  key: "ecran_pouces",
  label: "Écran",
  required: true,
  on_card: true,
  comparison: "at_least",
  unit: "pouces",
};
const WIFI = { type: "boolean", key: "wifi", label: "Wi-Fi", required: false, on_card: true, comparison: "equal" };

/** A category with no schema yet; its id. */
async function category(tx: TransactionSql): Promise<string> {
  const cat = id("cat");
  await tx`INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
           VALUES (${cat}, ${`Rayon ${id("n")}`}, NULL, true, ${AT}, ${AT})`;
  return cat;
}

/** The category's next schema version, published unless `draftOnly`. */
async function schema(tx: TransactionSql, cat: string, attributes: unknown = [SCREEN, WIFI], draftOnly = false) {
  const [row] = await tx<{ number: number }[]>`
    INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
    SELECT ${cat}, COALESCE(max(number), 0) + 1, 'draft', ${tx.json(attributes as never)}, ${AT}, 'usr_admin'
    FROM app.category_schema WHERE category_id = ${cat}
    RETURNING number`;
  const number = row?.number ?? 0;
  if (!draftOnly) {
    await tx`UPDATE app.category_schema SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
             WHERE category_id = ${cat} AND number = ${number}`;
  }
  return number;
}

/** An entry at version 1; its id. */
async function entry(sp: TransactionSql, kind: "family" | "variant", cat: string, family: string | null = null) {
  const made = id(kind === "family" ? "prd" : "var");
  await sp`INSERT INTO app.catalog_entry (id, kind, category_id, family_id, version, created_at, updated_at)
           VALUES (${made}, ${kind}, ${cat}, ${family}, 1, ${AT}, ${AT})`;
  return made;
}

interface Fields {
  number?: number;
  state?: string;
  schemaVersion?: number;
  title?: string;
  attributes?: unknown;
  brand?: string | null;
  model?: string | null;
  generic?: boolean | null;
  packCount?: number | null;
  conditions?: string[] | null;
  keys?: string[] | null;
  aliases?: string[];
  imageId?: string | null;
  imageKind?: string | null;
  placeholder?: boolean;
}

/** A version of `entryId`, inserted as a draft unless `state` says otherwise, with its kind's fields. */
function version(sp: TransactionSql, entryId: string, kind: "family" | "variant", cat: string, fields: Fields = {}) {
  const variant = kind === "variant";
  return sp`
    INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version, title,
                                     brand, model, generic, pack_count, attributes, required_attribute_keys,
                                     conditions, aliases, image_id, image_kind, placeholder, saved_at, saved_by)
    VALUES (${entryId}, ${kind}, ${cat}, ${fields.number ?? 1}, ${fields.state ?? "draft"}, false,
            ${fields.schemaVersion ?? 1}, ${fields.title ?? "Smart TV 43 pouces"},
            ${fields.brand === undefined ? null : fields.brand}, ${fields.model === undefined ? null : fields.model},
            ${fields.generic === undefined ? (variant ? true : null) : fields.generic},
            ${fields.packCount === undefined ? (variant ? 1 : null) : fields.packCount},
            ${sp.json(fields.attributes ?? [{ type: "number", key: "ecran_pouces", value: 43 }])},
            ${fields.keys === undefined ? (variant ? null : []) : fields.keys}::text[],
            ${fields.conditions === undefined ? (variant ? ["new"] : null) : fields.conditions}::text[],
            ${fields.aliases ?? ["télé 43"]}::text[], ${fields.imageId ?? null}, ${fields.imageKind ?? null},
            ${fields.placeholder ?? false}, ${AT}, 'usr_admin')`;
}

function publishVersion(sp: TransactionSql, entryId: string, number = 1) {
  return sp`UPDATE app.catalog_version SET state = 'published', published_at = ${LATER}, published_by = 'usr_admin'
            WHERE entry_id = ${entryId} AND number = ${number}`;
}

describe("a catalog entry", () => {
  it("keeps its kind, category, family and creation time; its version never goes back; nothing is deleted", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      const other = await category(tx);
      const family = await entry(tx, "family", cat);
      const variant = await entry(tx, "variant", cat, family);
      for (const change of [
        tx`UPDATE app.catalog_entry SET kind = 'variant', family_id = ${family} WHERE id = ${family}`,
        tx`UPDATE app.catalog_entry SET category_id = ${other} WHERE id = ${family}`,
        tx`UPDATE app.catalog_entry SET created_at = ${LATER}, updated_at = ${LATER} WHERE id = ${family}`,
      ]) {
        expect(await sqlState(tx, () => change)).toBe(REFUSED);
      }
      const otherFamily = await entry(tx, "family", cat);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.catalog_entry SET family_id = ${otherFamily} WHERE id = ${variant}`),
      ).toBe(REFUSED);
      await tx`UPDATE app.catalog_entry SET version = 3, updated_at = ${LATER} WHERE id = ${family}`;
      expect(await sqlState(tx, (sp) => sp`UPDATE app.catalog_entry SET version = 2 WHERE id = ${family}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.catalog_entry WHERE id = ${variant}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.catalog_entry CASCADE`)).toBe(REFUSED);
    });
  });

  it("is archived once, between its creation and its last change, and never brought back", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      const family = await entry(tx, "family", cat);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.catalog_entry SET archived_at = ${LATER} WHERE id = ${family}`),
      ).toBe(CHECK);
      await tx`UPDATE app.catalog_entry SET archived_at = ${LATER}, updated_at = ${LATER}, version = 2
               WHERE id = ${family}`;
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_entry SET archived_at = NULL, version = 3 WHERE id = ${family}`,
        ),
      ).toBe(REFUSED);
    });
  });

  it("puts a variant in a family of its own category, and a family in none", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      const other = await category(tx);
      const family = await entry(tx, "family", cat);
      const variant = await entry(tx, "variant", cat, family);
      expect(await sqlState(tx, (sp) => entry(sp, "variant", other, family))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => entry(sp, "variant", cat, variant))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => entry(sp, "variant", cat))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => entry(sp, "family", cat, family))).toBe(CHECK);
    });
  });
});

describe("an entry's versions (cat §11.2; T64)", () => {
  it("are born drafts, numbered one more than the last, one draft at a time", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      await schema(tx, cat);
      const family = await entry(tx, "family", cat);
      expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, { state: "published" }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, { number: 2 }))).toBe(REFUSED);
      await version(tx, family, "family", cat);
      expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, { number: 2 }))).toBe(UNIQUE);
      await publishVersion(tx, family);
      expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, { number: 2 }))).toBe("none");
    });
  });

  it("change as a draft by being saved again, then are published or discarded as saved, and never again", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      await schema(tx, cat);
      const family = await entry(tx, "family", cat);
      await version(tx, family, "family", cat);
      await tx`UPDATE app.catalog_version SET title = 'Smart TV 43 pouces Full HD', ready_for_review = true
               WHERE entry_id = ${family} AND number = 1`;
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_version SET state = 'published', published_at = ${LATER},
                       published_by = 'usr_admin', title = 'Autre' WHERE entry_id = ${family} AND number = 1`,
        ),
      ).toBe(REFUSED);
      await publishVersion(tx, family);
      for (const change of [
        tx`UPDATE app.catalog_version SET title = 'Autre' WHERE entry_id = ${family} AND number = 1`,
        tx`UPDATE app.catalog_version SET state = 'discarded', published_at = NULL, published_by = NULL
           WHERE entry_id = ${family} AND number = 1`,
      ]) {
        expect(await sqlState(tx, () => change)).toBe(REFUSED);
      }
      await version(tx, family, "family", cat, { number: 2 });
      await tx`UPDATE app.catalog_version SET state = 'discarded' WHERE entry_id = ${family} AND number = 2`;
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_version SET state = 'draft' WHERE entry_id = ${family} AND number = 2`,
        ),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.catalog_version WHERE entry_id = ${family}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.catalog_version`)).toBe(REFUSED);
    });
  });

  it("follow a published version of their own category's schema", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      const other = await category(tx);
      await schema(tx, cat);
      await schema(tx, cat, [SCREEN, WIFI], true);
      await schema(tx, other);
      const family = await entry(tx, "family", cat);
      expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, { schemaVersion: 2 }))).toBe(REFUSED);
      // A version that doesn't exist is no published one: the trigger refuses it before the foreign key.
      expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, { schemaVersion: 3 }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => version(sp, family, "family", other))).toBe(FOREIGN_KEY);
      expect(await sqlState(tx, (sp) => version(sp, family, "variant", cat))).toBe(FOREIGN_KEY);
      expect(await sqlState(tx, (sp) => version(sp, family, "family", cat))).toBe("none");
    });
  });

  it("hold only their kind's fields: no brand, pack or condition on a family; no required keys on a variant", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      await schema(tx, cat);
      const family = await entry(tx, "family", cat);
      const variant = await entry(tx, "variant", cat, family);
      for (const fields of [{ brand: "Écranor" }, { packCount: 1 }, { conditions: ["new"] }, { keys: null }]) {
        expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, fields))).toBe(CHECK);
      }
      for (const fields of [{ keys: ["wifi"] }, { generic: null }, { packCount: null }, { conditions: null }]) {
        expect(await sqlState(tx, (sp) => version(sp, variant, "variant", cat, fields))).toBe(CHECK);
      }
      for (const fields of [
        { conditions: ["new", "new"] },
        { conditions: ["refurbished"] },
        { conditions: [] },
        { imageId: id("img") },
        { imageId: id("img"), imageKind: "exact", placeholder: true },
      ]) {
        expect(await sqlState(tx, (sp) => version(sp, variant, "variant", cat, fields))).toBe(CHECK);
      }
      expect(
        await sqlState(tx, (sp) => version(sp, family, "family", cat, { imageId: id("img"), imageKind: "exact" })),
      ).toBe(CHECK);
      expect(
        await sqlState(tx, (sp) => version(sp, variant, "variant", cat, { imageId: id("img"), imageKind: "exact" })),
      ).toBe("none");
    });
  });

  it("state attribute values of the contract's shape, each key once, and at most 30 aliases", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      await schema(tx, cat);
      const family = await entry(tx, "family", cat);
      const values = (n: number) =>
        Array.from({ length: n }, (_, at) => ({ type: "boolean", key: `k${String(at)}`, value: true }));
      for (const attributes of [
        {},
        [{ type: "number", key: "ecran_pouces", value: "43" }],
        [{ type: "choice", key: "resolution", value: "Full HD" }],
        [{ type: "boolean", key: "wifi", value: "oui" }],
        [{ type: "number", key: "ecran_pouces", value: 43, label: "Écran" }],
        [{ type: "number", key: "Ecran", value: 43 }],
        [{ type: "date", key: "sortie", value: "2026" }],
        [
          { type: "number", key: "ecran_pouces", value: 43 },
          { type: "number", key: "ecran_pouces", value: 32 },
        ],
        values(41),
      ]) {
        expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, { attributes }))).toBe(CHECK);
      }
      const aliases = Array.from({ length: 31 }, (_, at) => `télé ${String(at)}`);
      for (const list of [aliases, ["télé", "télé"], [""], ["x".repeat(81)]]) {
        expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, { aliases: list }))).toBe(CHECK);
      }
      expect(await sqlState(tx, (sp) => version(sp, family, "family", cat, { attributes: values(40) }))).toBe("none");
    });
  });
});

/** A Stage 1 product in `cat` with one variant per spec list; the variants' ids. */
async function stageOne(
  tx: TransactionSql,
  cat: string,
  variants: { specs: unknown[]; brand?: string; status?: string; at?: string }[],
): Promise<{ product: string; variants: string[] }> {
  const product = id("prd");
  await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
           VALUES (${product}, ${cat}, 'Smart TV', ${`smart tv ${product.slice(-6).toLowerCase()}`}, ${AT})`;
  const ids: string[] = [];
  for (const [at, variant] of variants.entries()) {
    const made = id("var");
    await tx`INSERT INTO app.variant (id, product_id, label, brand, grade, pack_count, pack_container, size_value,
                                      size_unit, specs, equivalence_key, search_text, status, version, created_at,
                                      updated_at)
             VALUES (${made}, ${product}, ${`Smart TV ${String(at)}`}, ${variant.brand ?? null}, NULL, 1, NULL, NULL, NULL,
                     ${tx.json(variant.specs)}, ${`key ${made}`}, 'smart tv', ${variant.status ?? "active"}, 1,
                     ${variant.at ?? AT}, ${variant.at ?? AT})`;
    ids.push(made);
  }
  return { product, variants: ids };
}

const spec = (key: string, label: string, value: string) => ({ key, label, value });

describe("Stage 1's catalog carried over (ADR-044; `app.adopt_catalog_variant`)", () => {
  it("gives a category with no schema version 1, published by no one, from its variants' specs", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      const made = await stageOne(tx, cat, [
        {
          specs: [
            spec("ecran", "Écran", "43 pouces"),
            spec("wifi", "Wi-Fi", "Oui"),
            spec("couleur", "Couleur", "Noir"),
          ],
          at: "2026-12-02T08:40:00Z",
        },
        {
          specs: [
            spec("ecran", "Écran", "32 Pouces"),
            spec("wifi", "Wifi", "non"),
            spec("couleur", "Couleur", "Gris clair"),
          ],
          at: "2026-12-02T08:41:00Z",
        },
        { specs: [spec("ecran", "Écran", "55"), spec("wifi", "Wi-Fi", "oui")], at: "2026-12-02T08:42:00Z" },
      ]);
      for (const variant of made.variants)
        await tx`SELECT app.adopt_catalog_variant(${variant}, ${LATER}::timestamptz, NULL)`;
      const [row] = await tx<{ number: number; state: string; saved_by: string | null; attributes: unknown[] }[]>`
        SELECT number, state, saved_by, published_by, attributes FROM app.category_schema WHERE category_id = ${cat}`;
      expect(row).toMatchObject({ number: 1, state: "published", saved_by: null, published_by: null });
      expect(row?.attributes).toEqual([
        {
          type: "choice",
          key: "couleur",
          label: "Couleur",
          required: false,
          on_card: true,
          comparison: "equal",
          choices: [
            { value: "noir", label: "Noir" },
            { value: "gris_clair", label: "Gris clair" },
          ],
        },
        // "55" has no unit where the others say "pouces": the values aren't one number in one unit.
        {
          type: "choice",
          key: "ecran",
          label: "Écran",
          required: false,
          on_card: true,
          comparison: "equal",
          choices: [
            { value: "v_43_pouces", label: "43 pouces" },
            { value: "v_32_pouces", label: "32 Pouces" },
            { value: "v_55", label: "55" },
          ],
        },
        { type: "boolean", key: "wifi", label: "Wi-Fi", required: false, on_card: true, comparison: "equal" },
      ]);
      const [cat1] = await tx<{ version: number }[]>`SELECT version FROM app.category WHERE id = ${cat}`;
      expect(cat1?.version).toBe(2);
    });
  });

  it("reads a key whose every value is one number in one unit as a number in that unit", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      const made = await stageOne(tx, cat, [
        { specs: [spec("ecran", "Écran", "43 pouces")], at: "2026-12-02T08:40:00Z" },
        { specs: [spec("ecran", "Écran", "32,5 Pouces")], at: "2026-12-02T08:41:00Z" },
      ]);
      for (const variant of made.variants)
        await tx`SELECT app.adopt_catalog_variant(${variant}, ${LATER}::timestamptz, NULL)`;
      const [row] = await tx<{ attributes: unknown[] }[]>`
        SELECT attributes FROM app.category_schema WHERE category_id = ${cat}`;
      expect(row?.attributes).toEqual([
        {
          type: "number",
          key: "ecran",
          label: "Écran",
          required: false,
          on_card: true,
          comparison: "equal",
          unit: "pouces",
        },
      ]);
      const values = await tx<{ attributes: unknown[] }[]>`
        SELECT attributes FROM app.catalog_version WHERE entry_id = ANY(${made.variants}) ORDER BY title`;
      expect(values.map((value) => value.attributes)).toEqual([
        [{ type: "number", key: "ecran", value: 43 }],
        [{ type: "number", key: "ecran", value: 32.5 }],
      ]);
    });
  });

  it("makes the product a published family and each variant a published variant, stating the specs that fit", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      await schema(tx, cat, [SCREEN, WIFI]);
      const made = await stageOne(tx, cat, [
        { brand: "Écranor", specs: [spec("ecran_pouces", "Écran", "43 pouces"), spec("wifi", "Wi-Fi", "Oui")] },
        { specs: [spec("ecran_pouces", "Écran", "43 cm"), spec("couleur", "Couleur", "Noir")] },
        { specs: [], status: "archived", at: "2026-12-01T00:00:00Z" },
      ]);
      const [tv, generic, archived] = made.variants as [string, string, string];
      for (const variant of made.variants)
        await tx`SELECT app.adopt_catalog_variant(${variant}, ${LATER}::timestamptz, 'usr_admin')`;
      const entries = await tx<{ id: string; kind: string; family_id: string | null; archived: boolean }[]>`
        SELECT id, kind, family_id, archived_at IS NOT NULL AS archived FROM app.catalog_entry
        WHERE category_id = ${cat} ORDER BY kind, id`;
      expect(entries).toHaveLength(4);
      expect(entries).toEqual(
        expect.arrayContaining([
          { id: made.product, kind: "family", family_id: null, archived: false },
          { id: tv, kind: "variant", family_id: made.product, archived: false },
          { id: generic, kind: "variant", family_id: made.product, archived: false },
          { id: archived, kind: "variant", family_id: made.product, archived: true },
        ]),
      );
      const versions = await tx<
        {
          entry_id: string;
          state: string;
          schema_version: number;
          title: string;
          brand: string | null;
          generic: boolean | null;
          attributes: unknown[];
          required_attribute_keys: string[] | null;
          conditions: string[] | null;
          saved_by: string | null;
          published_by: string | null;
        }[]
      >`
        SELECT entry_id, state, schema_version, title, brand, generic, attributes, required_attribute_keys, conditions,
               saved_by, published_by
        FROM app.catalog_version WHERE category_id = ${cat}`;
      const of = (entryId: string) => versions.find((row) => row.entry_id === entryId);
      expect(of(made.product)).toMatchObject({
        state: "published",
        schema_version: 1,
        title: "Smart TV",
        attributes: [],
        required_attribute_keys: [],
        conditions: null,
        saved_by: "usr_admin",
        published_by: "usr_admin",
      });
      expect(of(tv)).toMatchObject({
        state: "published",
        brand: "Écranor",
        generic: false,
        conditions: ["new"],
        attributes: [
          { type: "number", key: "ecran_pouces", value: 43 },
          { type: "boolean", key: "wifi", value: true },
        ],
      });
      // "43 cm" isn't in pouces and "couleur" isn't in the schema: unstated (cat §8.1).
      expect(of(generic)).toMatchObject({ generic: true, attributes: [] });
      expect(versions).toHaveLength(4);
    });
  });

  it("refuses a category whose schema versions are all drafts, and changes nothing on a second adoption", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      await schema(tx, cat, [SCREEN], true);
      const made = await stageOne(tx, cat, [{ specs: [] }]);
      const [variant] = made.variants as [string];
      expect(
        await sqlState(tx, (sp) => sp`SELECT app.adopt_catalog_variant(${variant}, ${LATER}::timestamptz, NULL)`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`SELECT app.adopt_stage_one_catalog()`)).toBe(REFUSED);
      await tx`UPDATE app.category_schema SET state = 'published', published_at = ${LATER}, published_by = 'usr_admin'
               WHERE category_id = ${cat}`;
      await tx`SELECT app.adopt_catalog_variant(${variant}, ${LATER}::timestamptz, NULL)`;
      const before = await tx`SELECT * FROM app.catalog_version WHERE category_id = ${cat} ORDER BY entry_id`;
      await tx`SELECT app.adopt_catalog_variant(${variant}, ${LATER}::timestamptz, NULL)`;
      await tx`SELECT app.adopt_catalog_product(${made.product}, ${LATER}::timestamptz, NULL)`;
      expect(await tx`SELECT * FROM app.catalog_version WHERE category_id = ${cat} ORDER BY entry_id`).toEqual(before);
    });
  });
});

describe("the audit trail and the outbox (spec §19; T55)", () => {
  it("take an entry's creation, saves, discards and publications without a reason, and its archive with one", async () => {
    await rolledBack(sql, async (tx) => {
      const audit = (sp: TransactionSql, action: string, reason: string | null = null) =>
        sp`INSERT INTO app.audit_event (id, actor_id, action, target_type, target_id, reason, request_id, occurred_at)
           VALUES (${id("aud")}, 'usr_admin', ${action}, 'catalog_entry', 'prd_x', ${reason}, ${REQUEST}, ${AT})`;
      for (const action of [
        "catalog_entry.create",
        "catalog_entry.save",
        "catalog_entry.discard",
        "catalog_entry.publish",
      ]) {
        expect(await sqlState(tx, (sp) => audit(sp, action))).toBe("none");
      }
      expect(await sqlState(tx, (sp) => audit(sp, "catalog_entry.archive"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => audit(sp, "catalog_entry.archive", "Doublon"))).toBe("none");
      expect(await sqlState(tx, (sp) => audit(sp, "catalog_entry.delete"))).toBe(CHECK);
      for (const type of ["catalog_entry.published", "catalog_entry.archived"]) {
        expect(
          await sqlState(
            tx,
            (sp) => sp`INSERT INTO app.outbox_event (event_id, event_type, aggregate_type, aggregate_id,
                                                     aggregate_version, occurred_at, correlation_id, schema_version,
                                                     payload)
                       VALUES (${id("evt")}, ${type}, 'catalog_entry', 'prd_x', 2, ${AT}, ${REQUEST}, 1,
                               ${sp.json({ entry_id: "prd_x", number: 1 })})`,
          ),
        ).toBe("none");
      }
    });
  });
});
