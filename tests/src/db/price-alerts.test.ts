// What a buyer waits for and what reached it hold the shapes db/migrations/0053_price_alerts.sql gives them, whatever
// the API sends (spec §20; T8, T46, T59; FQ112, FQ113; docs/plans/stage-3-alerts.md section 3): an alert first made
// watching at version 1, for 30 days from its making or its renewal, one for a buyer and a pack, keeping both, one
// version up at a time; an amount that reached it recorded once, as a shop said it; and an alert deleted with all of
// it. Each test writes its own rows, with random ids, in a transaction that is rolled back.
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
const DAYS = 86_400_000;
const at = (ms: number) => new Date(Date.parse(AT) + ms).toISOString();

async function buyer(tx: TransactionSql): Promise<string> {
  const made = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${made}, 1, ${AT}, ${AT})`;
  return made;
}
const row = (user: string, vrt: string) => ({
  id: id("pal"),
  version: 1,
  user_id: user,
  variant_id: vrt,
  target_xof: 15_000,
  paused: false,
  created_at: AT,
  updated_at: AT,
  renewed_at: AT,
  expires_at: at(30 * DAYS),
});
async function alert(tx: TransactionSql, fields: Partial<ReturnType<typeof row>> = {}): Promise<string> {
  const made = { ...row(fields.user_id ?? (await buyer(tx)), fields.variant_id ?? (await variant(tx))), ...fields };
  await tx`INSERT INTO app.price_alert ${tx(made)}`;
  return made.id;
}
/** A shop's price of the pack said twice at the same amount, then at another; its id. */
async function price(tx: TransactionSql, vrt: string): Promise<string> {
  const [made, brn] = [id("prc"), (await branch(tx)).id];
  const said = (version: number) => ({
    version,
    availability: "in_stock",
    amount_xof: version < 3 ? 14_000 : 13_000,
    amount_version: version < 3 ? 1 : 3,
    catalog_version: 1,
    confirmed_at: at(version * 1_000),
  });
  await tx`INSERT INTO app.retail_quote ${tx({ id: made, branch_id: brn, variant_id: vrt, ...said(1) })}`;
  for (const version of [2, 3]) await tx`UPDATE app.retail_quote SET ${tx(said(version))} WHERE id = ${made}`;
  for (const version of [1, 2, 3]) {
    await tx`INSERT INTO app.retail_quote_version
             ${tx({ quote_id: made, ...said(version), person_id: "usr_awa", request_id: "req_1" })}`;
  }
  return made;
}
const hit = (tx: TransactionSql, alertId: string, priceId: string, amount: number) => tx`
  INSERT INTO app.price_alert_hit (alert_id, price_id, amount_version, found_at)
  VALUES (${alertId}, ${priceId}, ${amount}, ${AT})`;

describe("an alert (app.price_alert)", () => {
  it("is first made watching, at version 1, at a whole amount, for 30 days; one for a buyer and a pack", async () => {
    await rolledBack(sql, async (tx) => {
      const [user, vrt] = [await buyer(tx), await variant(tx)];
      const refused = (fields: Partial<ReturnType<typeof row>>) =>
        sqlState(tx, (sp) => alert(sp, { user_id: user, variant_id: vrt, ...fields }));
      expect(await refused({ version: 2 })).toBe(REFUSED);
      expect(await refused({ paused: true })).toBe(REFUSED);
      expect(await refused({ target_xof: 0 })).toBe(CHECK);
      expect(await refused({ target_xof: 1_000_000_001 })).toBe(CHECK);
      expect(await refused({ expires_at: at(31 * DAYS) })).toBe(CHECK);
      expect(await refused({ renewed_at: at(DAYS), expires_at: at(31 * DAYS) })).toBe(CHECK);
      expect(await refused({ variant_id: id("var") })).toBe(FOREIGN_KEY);
      await alert(tx, { user_id: user, variant_id: vrt });
      expect(await refused({})).toBe(UNIQUE);
      await alert(tx, { variant_id: vrt });
      await alert(tx, { user_id: user });
    });
  });

  it("keeps its buyer, its pack and its making, one version up at a time, never back in time", async () => {
    await rolledBack(sql, async (tx) => {
      const made = await alert(tx);
      const other = { user_id: await buyer(tx), variant_id: await variant(tx) };
      const set = (fields: object) =>
        sqlState(
          tx,
          (sp) =>
            sp`UPDATE app.price_alert SET ${sp({ version: 2, updated_at: at(DAYS), ...fields })} WHERE id = ${made}`,
        );
      expect(await set({ user_id: other.user_id })).toBe(REFUSED);
      expect(await set({ variant_id: other.variant_id })).toBe(REFUSED);
      expect(await set({ created_at: at(-DAYS) })).toBe(REFUSED);
      expect(await set({ version: 3 })).toBe(REFUSED);
      expect(await set({ version: 1 })).toBe(REFUSED);
      expect(await set({ updated_at: at(-1) })).toBe(REFUSED);
      expect(await set({ renewed_at: at(DAYS) })).toBe(CHECK);
      expect(await set({ paused: true, renewed_at: at(DAYS), expires_at: at(31 * DAYS), target_xof: 1 })).toBe("none");
      expect(await set({ version: 3, renewed_at: AT, expires_at: at(30 * DAYS) })).toBe(REFUSED);
    });
  });
});

describe("what reached it (app.price_alert_hit)", () => {
  it("names a version the shop said, once for each amount, and never changes", async () => {
    await rolledBack(sql, async (tx) => {
      const vrt = await variant(tx);
      const [made, prc] = [await alert(tx, { variant_id: vrt }), await price(tx, vrt)];
      const refused = (amount: number) => sqlState(tx, (sp) => hit(sp, made, prc, amount));
      expect(await refused(4)).toBe(FOREIGN_KEY);
      await hit(tx, made, prc, 1);
      // The same amount confirmed again is the same one; another is new.
      expect(await refused(1)).toBe(UNIQUE);
      await hit(tx, made, prc, 3);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.price_alert_hit SET found_at = ${at(1)}`)).toBe(REFUSED);
    });
  });

  it("goes with its alert, and so do its zones", async () => {
    await rolledBack(sql, async (tx) => {
      const vrt = await variant(tx);
      const [made, prc] = [await alert(tx, { variant_id: vrt }), await price(tx, vrt)];
      await tx`INSERT INTO app.price_alert_zone (alert_id, zone_id)
               SELECT ${made}, b.zone_id FROM app.branch b JOIN app.retail_quote q ON q.branch_id = b.id WHERE q.id = ${prc}`;
      await hit(tx, made, prc, 1);
      await tx`DELETE FROM app.price_alert WHERE id = ${made}`;
      expect(await tx`SELECT 1 FROM app.price_alert_zone WHERE alert_id = ${made}`).toHaveLength(0);
      expect(await tx`SELECT 1 FROM app.price_alert_hit WHERE alert_id = ${made}`).toHaveLength(0);
    });
  });
});
