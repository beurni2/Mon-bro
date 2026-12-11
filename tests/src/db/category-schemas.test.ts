// Categories and their attribute schemas hold the shapes db/migrations/0014_category_schemas.sql gives
// them, whatever the API sends (cat §3.1; spec §26; S02; T59, T64): a category's depth comes from its
// parent and stops at 3; it keeps its place and its version never goes back; two siblings never
// share a folded name; a schema version is born a draft, numbered one more than the last, one draft
// at a time, published as it was saved, then never changed, and never deleted. Each test writes its
// own rows, with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { letters, randomId } from "../random.ts";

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

/** A category under `parent`, with a fresh name unless one is given; its id. */
async function category(tx: TransactionSql, parent: string | null = null, name = `Rayon ${id("n")}`): Promise<string> {
  const cat = id("cat");
  await tx`INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
           VALUES (${cat}, ${name}, ${parent}, true, ${AT}, ${AT})`;
  return cat;
}

async function depthOf(tx: TransactionSql, cat: string): Promise<number | undefined> {
  const [row] = await tx<{ depth: number }[]>`SELECT depth FROM app.category WHERE id = ${cat}`;
  return row?.depth;
}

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

/** A schema version, inserted as a draft. */
function draft(sp: TransactionSql, cat: string, number: number, attributes: unknown = [SCREEN]) {
  return sp`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
            VALUES (${cat}, ${number}, 'draft', ${sp.json(attributes as never)}, ${AT}, 'usr_admin')`;
}

/** Publishes the category's draft as it stands. */
function publish(sp: TransactionSql, cat: string, number: number) {
  return sp`UPDATE app.category_schema SET state = 'published', published_at = ${LATER}, published_by = 'usr_admin'
            WHERE category_id = ${cat} AND number = ${number}`;
}

describe("a category's depth (the journal's follow-up from PR #42's reviews)", () => {
  it("comes from its parent, whatever the insert says, and stops at 3", async () => {
    await rolledBack(sql, async (tx) => {
      const top = await category(tx);
      const second = await category(tx, top);
      const third = await category(tx, second);
      expect([await depthOf(tx, top), await depthOf(tx, second), await depthOf(tx, third)]).toEqual([1, 2, 3]);
      expect(await sqlState(tx, (sp) => category(sp, third))).toBe(CHECK);
      const told = id("cat");
      await tx`INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at, depth)
               VALUES (${told}, ${id("Rayon")}, ${second}, true, ${AT}, ${AT}, 1)`;
      expect(await depthOf(tx, told)).toBe(3);
    });
  });

  it("refuses a child listed before its parent in one insert, so no chain grows past 3 under a wrong depth", async () => {
    await rolledBack(sql, async (tx) => {
      const top = await category(tx);
      const [parent, child] = [id("cat"), id("cat")];
      const both = (sp: TransactionSql, first: [string, string], second: [string, string]) =>
        sp`INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
           VALUES (${first[0]}, ${id("Rayon")}, ${first[1]}, true, ${AT}, ${AT}),
                  (${second[0]}, ${id("Rayon")}, ${second[1]}, true, ${AT}, ${AT})`;
      expect(await sqlState(tx, (sp) => both(sp, [child, parent], [parent, top]))).toBe(FOREIGN_KEY);
      expect(await sqlState(tx, (sp) => both(sp, [parent, top], [child, parent]))).toBe("none");
      expect([await depthOf(tx, parent), await depthOf(tx, child)]).toEqual([2, 3]);
      expect(await sqlState(tx, (sp) => category(sp, id("cat")))).toBe(FOREIGN_KEY);
    });
  });

  it("was given to the categories before the migration, from their parents", async () => {
    const rows = await sql<{ id: string; depth: number; parent_depth: number | null }[]>`
      SELECT c.id, c.depth, p.depth AS parent_depth
      FROM app.category c LEFT JOIN app.category p ON p.id = c.parent_id`;
    for (const row of rows) expect(row.depth).toBe((row.parent_depth ?? 0) + 1);
  });

  it("keeps its parent, depth, id and creation time; its name and active may change; its version never goes back", async () => {
    await rolledBack(sql, async (tx) => {
      const top = await category(tx);
      const other = await category(tx);
      const child = await category(tx, top);
      const change = (sp: TransactionSql, column: string, value: unknown) =>
        sp`UPDATE app.category SET ${sp(column)} = ${value as never} WHERE id = ${child}`;
      expect(await sqlState(tx, (sp) => change(sp, "parent_id", other))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, "parent_id", null))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, "depth", 1))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, "created_at", LATER))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, "name", id("Autre")))).toBe("none");
      expect(await sqlState(tx, (sp) => change(sp, "active", false))).toBe("none");
      expect(await sqlState(tx, (sp) => change(sp, "version", 2))).toBe("none");
      expect(await sqlState(tx, (sp) => change(sp, "version", 1))).toBe(REFUSED);
    });
  });
});

describe("a category's name among its siblings", () => {
  it("is one name however it's written, under a parent and at the top", async () => {
    await rolledBack(sql, async (tx) => {
      const tag = letters(8);
      const top = await category(tx, null, `Téléviseurs ${tag}`);
      expect(await sqlState(tx, (sp) => category(sp, null, `televiseurs ${tag}`))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => category(sp, null, `TÉLÉVISEURS — ${tag.toUpperCase()} !`))).toBe(UNIQUE);
      const other = await category(tx);
      await category(tx, top, "Écrans plats");
      expect(await sqlState(tx, (sp) => category(sp, top, "ecrans plats"))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => category(sp, other, "ECRANS PLATS"))).toBe("none");
    });
  });
});

describe("a category's schema versions (cat §3.1)", () => {
  it("are born drafts, numbered one more than the last, one draft at a time", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      expect(await sqlState(tx, (sp) => draft(sp, cat, 2))).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) => sp`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by,
                                                     published_at, published_by)
                     VALUES (${cat}, 1, 'published', '[]'::jsonb, ${AT}, 'usr_admin', ${AT}, 'usr_admin')`,
        ),
      ).toBe(REFUSED);
      await draft(tx, cat, 1);
      expect(await sqlState(tx, (sp) => draft(sp, cat, 2))).toBe(UNIQUE);
      await publish(tx, cat, 1);
      expect(await sqlState(tx, (sp) => draft(sp, cat, 3))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => draft(sp, cat, 2, [SCREEN, WIFI]))).toBe("none");
    });
  });

  it("let a draft be saved again, and published as it was saved, naming when and by whom", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      await draft(tx, cat, 1);
      expect(
        await sqlState(
          tx,
          (
            sp,
          ) => sp`UPDATE app.category_schema SET attributes = ${sp.json([SCREEN, WIFI] as never)}, saved_at = ${LATER},
                                                  saved_by = 'usr_other'
                     WHERE category_id = ${cat} AND number = 1`,
        ),
      ).toBe("none");
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.category_schema SET state = 'published' WHERE category_id = ${cat} AND number = 1`,
        ),
      ).toBe(CHECK);
      expect(
        await sqlState(
          tx,
          (
            sp,
          ) => sp`UPDATE app.category_schema SET state = 'published', published_at = ${LATER}, published_by = 'usr_admin',
                                                  attributes = '[]'::jsonb
                     WHERE category_id = ${cat} AND number = 1`,
        ),
      ).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (
            sp,
          ) => sp`UPDATE app.category_schema SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
                     WHERE category_id = ${cat} AND number = 1`,
        ),
      ).toBe(CHECK);
      expect(await sqlState(tx, (sp) => publish(sp, cat, 1))).toBe("none");
    });
  });

  it("never change once published, and are never deleted", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      await draft(tx, cat, 1);
      await publish(tx, cat, 1);
      const update = (set: string) => (sp: TransactionSql) =>
        sp.unsafe(`UPDATE app.category_schema SET ${set} WHERE category_id = $1 AND number = 1`, [cat]);
      expect(await sqlState(tx, update(`attributes = '[]'::jsonb`))).toBe(REFUSED);
      expect(await sqlState(tx, update(`published_by = 'usr_other'`))).toBe(REFUSED);
      expect(await sqlState(tx, update(`number = 9`))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.category_schema WHERE category_id = ${cat}`)).not.toBe(
        "none",
      );
      await draft(tx, cat, 2);
      expect(
        await sqlState(tx, (sp) => sp`DELETE FROM app.category_schema WHERE category_id = ${cat} AND number = 2`),
      ).not.toBe("none");
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.category_schema`)).not.toBe("none");
    });
  });

  it("hold a list of at most 40 attributes, each a known type with a key of the contract's pattern, each key once", async () => {
    await rolledBack(sql, async (tx) => {
      const cat = await category(tx);
      const many = Array.from({ length: 41 }, (_, i) => ({ ...WIFI, key: `cle_${String(i)}` }));
      for (const attributes of [
        { key: "wifi" },
        many,
        [{ ...WIFI, key: "Wifi" }],
        [{ ...WIFI, key: "1wifi" }],
        [WIFI, { ...SCREEN, key: "wifi" }],
        [{ ...WIFI, type: "text" }],
        [{ ...WIFI, type: undefined }],
        [{ ...WIFI, key: undefined }],
        ["wifi"],
      ]) {
        expect(await sqlState(tx, (sp) => draft(sp, cat, 1, attributes))).toBe(CHECK);
      }
      expect(await sqlState(tx, (sp) => draft(sp, cat, 1, many.slice(0, 40)))).toBe("none");
    });
  });
});

describe("the audit trail and the outbox (spec §19; T55)", () => {
  it("take a category's creation, a schema's save and its publication, each without a reason", async () => {
    await rolledBack(sql, async (tx) => {
      const audit = (sp: TransactionSql, action: string, targetType = "category") =>
        sp`INSERT INTO app.audit_event (id, actor_id, action, target_type, target_id, reason, request_id, occurred_at)
           VALUES (${id("aud")}, 'usr_admin', ${action}, ${targetType}, 'cat_x', NULL, ${REQUEST}, ${AT})`;
      for (const action of ["category.create", "category_schema.save", "category_schema.publish"]) {
        expect(await sqlState(tx, (sp) => audit(sp, action))).toBe("none");
      }
      expect(await sqlState(tx, (sp) => audit(sp, "category.delete"))).toBe(CHECK);
      // Other actions still need their reason: only the three new ones may go without (`reason_given`).
      expect(await sqlState(tx, (sp) => audit(sp, "catalog.merge", "category"))).toBe(CHECK);
      expect(
        await sqlState(
          tx,
          (
            sp,
          ) => sp`INSERT INTO app.outbox_event (event_id, event_type, aggregate_type, aggregate_id, aggregate_version,
                                                  occurred_at, correlation_id, schema_version, payload)
                     VALUES (${id("evt")}, 'category_schema.published', 'category', 'cat_x', 2, ${AT}, ${REQUEST}, 1,
                             ${sp.json({ category_id: "cat_x", number: 1 })})`,
        ),
      ).toBe("none");
    });
  });
});
