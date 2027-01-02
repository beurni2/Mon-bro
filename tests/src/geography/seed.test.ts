// dev's seed (db/seed/geography.sql; docs/plans/stage-1-geography.md, "dev"; T60): it applies as
// `ops seed` applies it, twice without change, and names the places and categories by the
// contract's own example ids and names, so the app's fixtures and `dev` agree. Both localities
// start closed: opening one is Studio's change. Applied in a transaction rolled back, so it leaves
// nothing behind.
import { join } from "node:path";
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { applySeed, readSeeds } from "@monbro/ops";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, ROOT } from "../database.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

type Example = { value: { items: { id: string; name: string }[] } };

function example(path: string, name: string): { id: string; name: string }[] {
  const paths = openapi.paths as unknown as Record<
    string,
    { get: { responses: { 200: { content: { "application/json": { examples: Record<string, Example> } } } } } }
  >;
  const value = paths[path]?.get.responses[200].content["application/json"].examples[name]?.value;
  if (!value) throw new Error(`seed: openapi.json has no example ${name} at ${path}`);
  return value.items.map((item) => ({ id: item.id, name: item.name }));
}

describe("dev's seed", () => {
  it("adds the contract's localities, Ouagadougou's four zones with the founder's 24 (FQ177) and the categories, both cities closed, and runs again unchanged", async () => {
    const files = await readSeeds(join(ROOT, "db", "seed"));
    // products.sql (the catalog's fixture products), synthetic_catalog.sql (part 4b's catalog),
    // synthetic_shops.sql (slice 2c's shops) and synthetic_shops_prices.sql (their prices) run after it, by name:
    // tests/src/catalog/seed.test.ts, shops-seed.test.ts and prices-seed.test.ts.
    expect(files.map((file) => file.name)).toEqual([
      "geography.sql",
      "ouagadougou_zones.sql",
      "products.sql",
      "synthetic_catalog.sql",
      "synthetic_shops.sql",
      "synthetic_shops_prices.sql",
    ]);
    await rolledBack(sql, async (tx) => {
      for (const file of files) await tx.savepoint((sp) => applySeed(sp, file));
      const read = async () => ({
        localities: await tx<{ id: string; name: string; active: boolean }[]>`
          SELECT id, name, active FROM app.locality WHERE id IN ('loc_ouagadougou', 'loc_bobo_dioulasso') ORDER BY name DESC`,
        zones: await tx<{ id: string; name: string }[]>`
          SELECT id, name FROM app.zone WHERE locality_id = 'loc_ouagadougou' AND active ORDER BY name`,
        categories: await tx<{ id: string; name: string }[]>`
          SELECT id, name FROM app.category
          WHERE id = ANY(${example("/v1/categories", "all").map((c) => c.id)}) AND parent_id IS NULL AND active
          ORDER BY name`,
      });
      const first = await read();
      expect(first.localities.map(({ id, name }) => ({ id, name }))).toEqual(example("/v1/localities", "pilot"));
      expect(first.localities.map((locality) => locality.active)).toEqual([false, false]);
      expect(first.zones).toHaveLength(28);
      expect(new Set(first.zones.map((zone) => zone.name)).size).toBe(28);
      expect(first.zones).toEqual(expect.arrayContaining(example("/v1/zones", "ouagadougou")));
      expect(first.categories).toEqual(example("/v1/categories", "all"));

      for (const file of files) await tx.savepoint((sp) => applySeed(sp, file));
      expect(await read()).toEqual(first);
    });
  });
});
