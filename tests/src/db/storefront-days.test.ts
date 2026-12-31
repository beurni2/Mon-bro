// A shop's audience holds the shape db/migrations/0112_storefront_visits.sql gives it, whatever the API sends (ADR-099;
// T9, T59; docs/plans/stage-6-boutiques.md section "The rules of the audience"): a branch's day once, two totals that only
// grow, and no column that could hold anyone. Each test writes its own rows, with random ids, in a transaction that is
// rolled back.
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId as id } from "../random.ts";
import { branch } from "./pack-rows.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
const FOREIGN_KEY = "23503";
const DAY = "2026-12-24";

describe("a shop's day", () => {
  it("is a branch's, once, with two totals that only grow", async () => {
    await rolledBack(sql, async (tx) => {
      const [{ id: at }, { id: other }] = [await branch(tx), await branch(tx)];
      await tx`INSERT INTO app.storefront_day ${tx({ branch_id: at, day: DAY, visits: 2, product_views: 1 })}`;
      const opened = (set: { visits?: number; product_views?: number; day?: string; branch_id?: string }) =>
        sqlState(tx, (sp) => sp`UPDATE app.storefront_day SET ${sp(set)} WHERE branch_id = ${at}`);
      expect(await opened({ visits: 3 })).toBe("none");
      expect(await opened({ product_views: 2 })).toBe("none");
      expect(await opened({ visits: 2 })).toBe(REFUSED);
      expect(await opened({ product_views: 0 })).toBe(REFUSED);
      expect(await opened({ day: "2026-12-25" })).toBe(REFUSED);
      expect(await opened({ branch_id: other })).toBe(REFUSED);
      const another = (branch_id: string, day: string, visits: number) =>
        sqlState(tx, (sp) => sp`INSERT INTO app.storefront_day ${sp({ branch_id, day, visits })}`);
      expect(await another(at, DAY, 1)).toBe(UNIQUE);
      expect(await another(id("brn"), DAY, 1)).toBe(FOREIGN_KEY);
      expect(await another(other, DAY, -1)).toBe(CHECK);
    });
  });

  it("has nothing of anyone", async () => {
    const columns = await sql<{ name: string }[]>`
      SELECT attname AS name FROM pg_catalog.pg_attribute
      WHERE attrelid = 'app.storefront_day'::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum`;
    expect(columns.map(({ name }) => name)).toEqual(["branch_id", "day", "visits", "product_views"]);
  });
});
