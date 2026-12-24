// dev's sample prices of the day (db/seed/synthetic_shops_prices.sql; docs/plans/stage-3-compare.md section 6;
// T2, T60, T64): the seeded shops' prices, of the packs Studio follows alone, confirmed again at each run of
// `ops seed`, at the server's time. Applied as `ops seed` applies it, in transactions rolled back.
import { join } from "node:path";
import { applySeed, readSeeds } from "@monbro/ops";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, ROOT } from "../database.ts";
import { randomId } from "../random.ts";
import { mergeSeeded } from "./seed-merge.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const HISENSE = "var_seed_hisense_43_wifi";
const TCL = "var_seed_tcl_43";
const NOVAPHONE = "var_seed_novaphone_a5";

async function seeded(tx: TransactionSql): Promise<void> {
  for (const file of await readSeeds(join(ROOT, "db", "seed"))) await tx.savepoint((sp) => applySeed(sp, file));
}

/** Follows a pack, as followDailyPack writes it. */
async function follow(tx: TransactionSql, variantId: string): Promise<void> {
  const change = randomId("dpc");
  await tx`SET CONSTRAINTS ALL DEFERRED`;
  await tx`
    INSERT INTO app.daily_pack_change (id, variant_id, number, change, preview_id, reason, operator_id, changed_at)
    VALUES (${change}, ${variantId}, 1, 'followed', NULL, 'Comparé dans les boutiques du pilote', 'usr_admin',
            '2026-12-24T08:00:00Z')`;
  await tx`
    INSERT INTO app.daily_pack (variant_id, change_id, followed_since)
    VALUES (${variantId}, ${change}, '2026-12-24T08:00:00Z')`;
  await tx`SET CONSTRAINTS ALL IMMEDIATE`;
}

const said = (tx: TransactionSql) => tx<Record<string, unknown>[]>`
  SELECT q.branch_id, q.variant_id, q.version, q.availability, q.amount_xof::int4 AS amount_xof, q.amount_version,
         q.confirmed_at BETWEEN now() AND clock_timestamp() AS just_now,
         (SELECT count(*)::int4 FROM app.retail_quote_version v WHERE v.quote_id = q.id) AS versions
  FROM app.retail_quote q WHERE q.branch_id LIKE 'brn\\_seed\\_%' ORDER BY q.branch_id`;

describe("dev's sample prices of the day", () => {
  it("are confirmed for the packs Studio follows alone, again at each run", async () => {
    await rolledBack(sql, async (tx) => {
      await seeded(tx);
      expect(await said(tx)).toEqual([]);

      await follow(tx, HISENSE);
      await follow(tx, NOVAPHONE);
      await seeded(tx);
      const line = (branch_id: string, variant_id: string, amount_xof: number) => ({
        branch_id,
        variant_id,
        amount_xof,
        availability: "in_stock",
        amount_version: 1,
        just_now: true,
      });
      const lines = [
        line("brn_seed_awa_gounghin", HISENSE, 149_000),
        line("brn_seed_awa_pissy", HISENSE, 146_500),
        line("brn_seed_fatim_gounghin", NOVAPHONE, 71_500),
      ];
      expect(await said(tx)).toEqual(lines.map((one) => ({ ...one, version: 1, versions: 1 })));
      // Each is current on its shop's own list (what a buyer sees waits for Studio's switch).
      const standing = await tx<{ standing: string }[]>`
        SELECT standing FROM app.price_lines(ARRAY['brn_seed_awa_gounghin', 'brn_seed_awa_pissy']::app.id[], NULL,
                                             clock_timestamp())`;
      expect(standing.map((row) => row.standing)).toEqual(["current", "current"]);

      const before = await tx<
        { id: string; at: string }[]
      >`SELECT id, confirmed_at::text AS at FROM app.retail_quote ORDER BY id`;
      await seeded(tx);
      expect(await said(tx)).toEqual(lines.map((one) => ({ ...one, version: 2, versions: 2 })));
      const [moved] = await tx<{ moved: boolean }[]>`
        SELECT bool_and(q.confirmed_at > b.at) AS moved
        FROM app.retail_quote q
        JOIN jsonb_to_recordset(${tx.json([...before])}) AS b (id text, at timestamptz)
          ON b.id = q.id`;
      expect(moved?.moved).toBe(true);
    });
  });

  it("are confirmed at dev's time, its offset included, and by no shop that stopped selling the pack", async () => {
    await rolledBack(sql, async (tx) => {
      await seeded(tx);
      await follow(tx, HISENSE);
      await tx`CREATE TABLE app.dev_clock (offset_microseconds bigint NOT NULL)`;
      await tx`ALTER TABLE app.dev_clock ENABLE ROW LEVEL SECURITY`;
      await tx`INSERT INTO app.dev_clock VALUES (${String(36 * 3_600_000_000)})`;
      await tx`
        UPDATE app.branch_product SET state = 'paused', version = version + 1, updated_at = now()
        WHERE id = 'bpr_seed_awa_pissy_hisense'`;
      await seeded(tx);
      const rows = await tx<{ branch_id: string; hours: number }[]>`
        SELECT branch_id, round(EXTRACT(EPOCH FROM confirmed_at - now()) / 3600)::int4 AS hours
        FROM app.retail_quote WHERE branch_id LIKE 'brn\\_seed\\_%'`;
      expect(rows).toEqual([{ branch_id: "brn_seed_awa_gounghin", hours: 36 }]);
    });
  });

  it("say nothing of a pack merged since, nor of the one it joined, whose price nobody gave", async () => {
    await rolledBack(sql, async (tx) => {
      await seeded(tx);
      for (const pack of [HISENSE, TCL]) await follow(tx, pack);
      await seeded(tx);
      const prices = async () =>
        (await said(tx)).map(({ branch_id, variant_id, versions }) => [branch_id, variant_id, versions]);
      expect(await prices()).toEqual([
        ["brn_seed_awa_gounghin", HISENSE, 1],
        ["brn_seed_awa_pissy", HISENSE, 1],
        ["brn_seed_fanta_gounghin", TCL, 1],
      ]);
      // Studio stops following the duplicate as it merges it; the shop's registration is the kept pack's now.
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      await tx`DELETE FROM app.daily_pack WHERE variant_id = ${TCL}`;
      await tx`
        INSERT INTO app.daily_pack_change (id, variant_id, number, change, preview_id, reason, operator_id, changed_at)
        VALUES ('dpc_prices_seed_merged', ${TCL}, 2, 'merged', NULL, 'Doublon', 'usr_admin', '2026-12-24T09:00:00Z')`;
      await mergeSeeded(tx, TCL, HISENSE);
      await seeded(tx);
      expect(await prices()).toEqual([
        ["brn_seed_awa_gounghin", HISENSE, 2],
        ["brn_seed_awa_pissy", HISENSE, 2],
        ["brn_seed_fanta_gounghin", TCL, 1],
      ]);
    });
  });
});
