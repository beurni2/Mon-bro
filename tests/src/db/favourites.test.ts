// What a buyer keeps holds the shape db/migrations/0054_favourites.sql gives it, whatever the API sends (spec §20; T7,
// T59; docs/plans/stage-3-favourites.md section 3): a pack or a shop, one of the two, once for a buyer, never changed.
// Each test writes its own rows, with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId as id } from "../random.ts";
import { AT, branch, variant } from "./pack-rows.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
const FOREIGN_KEY = "23503";

async function buyer(tx: TransactionSql): Promise<string> {
  const made = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${made}, 1, ${AT}, ${AT})`;
  return made;
}
const keep = (tx: TransactionSql, user: string, variantId: string | null, branchId: string | null) =>
  tx`INSERT INTO app.favourite (id, user_id, variant_id, branch_id, saved_at)
     VALUES (${id("fav")}, ${user}, ${variantId}, ${branchId}, ${AT})`;

describe("a favourite", () => {
  it("is a pack or a shop, one of the two, there, once for each buyer", async () => {
    await rolledBack(sql, async (tx) => {
      const [debby, ben, vrt, brn] = [await buyer(tx), await buyer(tx), await variant(tx), (await branch(tx)).id];
      await keep(tx, debby, vrt, null);
      await keep(tx, debby, null, brn);
      await keep(tx, ben, vrt, null);
      const refused = (user: string, variantId: string | null, branchId: string | null) =>
        sqlState(tx, (sp) => keep(sp, user, variantId, branchId));
      expect(await refused(debby, vrt, null)).toBe(UNIQUE);
      expect(await refused(debby, null, brn)).toBe(UNIQUE);
      expect(await refused(ben, null, null)).toBe(CHECK);
      expect(await refused(ben, vrt, brn)).toBe(CHECK);
      expect(await refused(ben, id("var"), null)).toBe(FOREIGN_KEY);
      expect(await refused(ben, null, id("bra"))).toBe(FOREIGN_KEY);
      expect(await refused(id("usr"), vrt, null)).toBe(FOREIGN_KEY);
    });
  });

  it("is kept as it was, or removed", async () => {
    await rolledBack(sql, async (tx) => {
      const debby = await buyer(tx);
      await keep(tx, debby, await variant(tx), null);
      const later = "2026-12-03T09:00:00Z";
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.favourite SET saved_at = ${later} WHERE user_id = ${debby}`),
      ).toBe(REFUSED);
      expect(await tx`DELETE FROM app.favourite WHERE user_id = ${debby} RETURNING 1`).toHaveLength(1);
    });
  });
});
