// A price drawn to be checked holds the shape db/migrations/0056_price_checks.sql gives it, whatever the API sends (spec
// §35; T2, T45, T59; FQ118, FQ120; docs/plans/stage-3-price-checks.md section 2): five a day at most for a locality, one
// a shop, each a price that shop had confirmed within 24 hours; then its result, once; and a price taken down is the
// shop's last word at the amount drawn, its confirmation as it was. Each test writes its own rows, with random ids, in a
// transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId as id } from "../random.ts";
import { AT, branch, variant } from "./pack-rows.ts";
import { at, PRICE, priced, registered, REQUEST, row as reservation, world } from "./reservation-rows.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
const DRAWN = at(1);
const SEEN = at(3);

/** A shop with its price of a fresh pack, or of `of`, confirmed at `AT`; its place. */
async function shop(tx: TransactionSql, of?: string, locality?: string) {
  const made = await branch(tx);
  if (locality !== undefined) {
    const zone = id("zon");
    await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
             VALUES (${zone}, ${locality}, 'Pissy', true, ${AT}, ${AT})`;
    await tx`UPDATE app.branch SET zone_id = ${zone}, locality_id = ${locality}, version = version + 1, updated_at = ${AT}
             WHERE id = ${made.id}`;
  }
  const pack = of ?? (await variant(tx));
  const price = id("prc");
  await priced(tx, { price, branch: made.id, variant: pack });
  const [row] = await tx<{ locality_id: string }[]>`SELECT locality_id FROM app.branch WHERE id = ${made.id}`;
  return { branch: made.id, price, variant: pack, locality: row?.locality_id ?? "" };
}
type Shop = Awaited<ReturnType<typeof shop>>;

async function draw(tx: TransactionSql, of: Shop, fields: object = {}): Promise<string> {
  const row = {
    ...{ id: id("pck"), locality_id: of.locality, day: AT.slice(0, 10), place: 1, branch_id: of.branch },
    ...{ price_id: of.price, price_version: 1, drawn_at: DRAWN, ...fields },
  };
  await tx`INSERT INTO app.price_check ${tx(row)}`;
  return row.id;
}
const found = { outcome: "different_amount", recorded_by: "usr_admin", request_id: REQUEST, recorded_at: SEEN };
const record = (tx: TransactionSql, check: string, fields: object = {}) =>
  tx`UPDATE app.price_check SET ${tx({ ...found, ...fields })} WHERE id = ${check}`;

/** The price's next version: what it says with `change`. */
async function next(tx: TransactionSql, of: Shop, change: object = {}): Promise<number> {
  const [row] = await tx<{ version: number }[]>`
    UPDATE app.retail_quote SET ${tx({ ...change })}, version = version + 1 WHERE id = ${of.price} RETURNING version`;
  if (row === undefined) throw new Error("price-checks: no price");
  await tx`
    INSERT INTO app.retail_quote_version (quote_id, version, availability, amount_xof, amount_version, catalog_version,
                                          confirmed_at, person_id, request_id)
    SELECT id, version, availability, amount_xof, amount_version, catalog_version, confirmed_at, 'usr_admin', ${REQUEST}
    FROM app.retail_quote WHERE id = ${of.price}`;
  return row.version;
}
const down = (tx: TransactionSql, of: Shop) => next(tx, of, { confirmed_at: AT });

/** Le Prix du Jour follows the pack. */
async function follow(tx: TransactionSql, variantId: string): Promise<void> {
  const change = id("dpc");
  await tx`
    INSERT INTO app.daily_pack_change (id, variant_id, number, change, preview_id, reason, operator_id, changed_at)
    VALUES (${change}, ${variantId}, 1, 'followed', NULL, 'Comparé dans les boutiques', 'usr_admin', ${AT})`;
  await tx`INSERT INTO app.daily_pack (variant_id, change_id, followed_since) VALUES (${variantId}, ${change}, ${AT})`;
}

/** What the one rule says of the shop's line at `when`. */
async function standing(tx: TransactionSql, of: Shop, when: string): Promise<string | undefined> {
  const [row] = await tx<{ standing: string }[]>`
    SELECT standing FROM app.price_lines(ARRAY[${of.branch}]::app.id[], ARRAY[${of.variant}]::app.id[], ${when})`;
  return row?.standing;
}

describe("a price drawn (app.price_check)", () => {
  it("is one the shop had in stock and within its 24 hours, that day, without a result (T2)", async () => {
    await rolledBack(sql, async (tx) => {
      const [here, other] = [await shop(tx), await shop(tx)];
      const refused = (fields: object) => sqlState(tx, (sp) => draw(sp, here, fields));
      expect(await refused({ price_version: 2 })).toBe(REFUSED);
      expect(await refused({ price_id: other.price })).toBe(REFUSED);
      expect(await refused({ locality_id: other.locality })).toBe(REFUSED);
      expect(await refused({ day: "2026-12-25" })).toBe(REFUSED);
      expect(await refused({ drawn_at: at(0, -1) })).toBe(REFUSED);
      expect(await refused({ day: "2026-12-25", drawn_at: at(24) })).toBe(REFUSED);
      expect(await refused({ ...found })).toBe(REFUSED);
      await next(tx, here, { availability: "unavailable", confirmed_at: at(0, 1_000) });
      expect(await refused({ price_version: 2 })).toBe(REFUSED);
      expect(await refused({ day: "2026-12-25", drawn_at: at(24, -1) })).toBe("none");
      expect(await refused({ drawn_at: AT })).toBe("none");
    });
  });

  it("is one of five a day at most for its locality, one a shop (FQ118)", async () => {
    await rolledBack(sql, async (tx) => {
      const first = await shop(tx);
      const second = await shop(tx, undefined, first.locality);
      await draw(tx, first);
      expect(await sqlState(tx, (sp) => draw(sp, second))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => draw(sp, first, { place: 2 }))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => draw(sp, second, { place: 6 }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => draw(sp, second, { place: 0 }))).toBe(CHECK);
      await draw(tx, second, { place: 5 });
    });
  });

  it("takes its result once, whole, and keeps what was drawn (T45)", async () => {
    await rolledBack(sql, async (tx) => {
      const [here, other] = [await shop(tx), await shop(tx)];
      const check = await draw(tx, here);
      const refused = (fields: object) => sqlState(tx, (sp) => record(sp, check, fields));
      expect(await refused({ recorded_by: null })).toBe(CHECK);
      expect(await refused({ request_id: null })).toBe(CHECK);
      expect(await refused({ recorded_at: null })).toBe(CHECK);
      expect(await refused({ recorded_at: at(1, -1) })).toBe(CHECK);
      expect(await refused({ outcome: "closed" })).toBe(CHECK);
      expect(await refused({ note: " à la caisse" })).toBe(CHECK);
      expect(await refused({ place: 2 })).toBe(REFUSED);
      expect(await refused({ branch_id: other.branch })).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.price_check SET note = 'Vu' WHERE id = ${check}`)).toBe(REFUSED);
      await record(tx, check, { note: "14 800 F à la caisse" });
      expect(await refused({ outcome: "honoured" })).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.price_check WHERE id = ${check}`)).toBe(REFUSED);
    });
  });
});

describe("a price a check took down", () => {
  it("is the shop's last word at the amount drawn, its confirmation as it was, once (T2; FQ120)", async () => {
    await rolledBack(sql, async (tx) => {
      const here = await shop(tx);
      const check = await draw(tx, here);
      const refused = (fields: object) => sqlState(tx, (sp) => record(sp, check, fields));
      expect(await refused({ withdrawn_version: 1 })).toBe(REFUSED);
      expect(await refused({ withdrawn_version: 2 })).toBe(REFUSED);
      // The shop's word since, or a version that says otherwise than it did, isn't what the check took down.
      for (const change of [
        { amount_xof: PRICE + 500, amount_version: 2 },
        { confirmed_at: at(2) },
        { availability: "unavailable" },
        { amount_version: 2 },
      ]) {
        const state = await sqlState(tx, async (sp) => {
          await next(sp, here, { confirmed_at: AT, ...change });
          await record(sp, check, { withdrawn_version: 2 });
        });
        expect(state, JSON.stringify(change)).toBe(REFUSED);
      }
      for (const since of [
        { amount_xof: PRICE + 500, amount_version: 2 },
        { availability: "unavailable", confirmed_at: at(2) },
      ]) {
        const state = await sqlState(tx, async (sp) => {
          await next(sp, here, { confirmed_at: AT, ...since });
          await next(sp, here, { availability: "in_stock", amount_xof: PRICE });
          await record(sp, check, { withdrawn_version: 3 });
        });
        expect(state, JSON.stringify(since)).toBe(REFUSED);
      }
      // Another amount said since stays, however faithfully the version after it repeats it.
      const otherAmount = await sqlState(tx, async (sp) => {
        await next(sp, here, { amount_xof: PRICE + 500, amount_version: 2, confirmed_at: at(2) });
        await next(sp, here, { confirmed_at: at(2) });
        await record(sp, check, { withdrawn_version: 3 });
      });
      expect(otherAmount).toBe(REFUSED);
      expect(await down(tx, here)).toBe(2);
      expect(await refused({ outcome: "honoured", withdrawn_version: 2 })).toBe(CHECK);
      expect(await refused({ withdrawn_version: 2, recorded_at: at(24) })).toBe(REFUSED);
      const second = await draw(tx, here, { day: "2026-12-25", drawn_at: at(23) });
      await record(tx, check, { withdrawn_version: 2 });
      // A second check of the same price can't have taken down the same version, nor the one after it.
      const recorded = { recorded_at: at(23), withdrawn_version: 2 };
      expect(await sqlState(tx, (sp) => record(sp, second, recorded))).toBe(UNIQUE);
      expect(await down(tx, here)).toBe(3);
      expect(await sqlState(tx, (sp) => record(sp, second, { ...recorded, withdrawn_version: 3 }))).toBe(REFUSED);
    });
  });

  it("is drawn no more, and nothing is reserved at it, until the shop says something else (T27)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const [row] = await tx<{ locality_id: string }[]>`SELECT locality_id FROM app.branch WHERE id = ${w.branch}`;
      const here = { ...w, locality: row?.locality_id ?? "" };
      const check = await draw(tx, here);
      await down(tx, here);
      const reserving = () => sqlState(tx, reservation(w, "daily_price", { price_version: 2, created_at: at(4) }));
      expect(await reserving()).toBe("none");
      await record(tx, check, { withdrawn_version: 2 });
      expect(await reserving()).toBe(REFUSED);
      const again = { day: "2026-12-25", drawn_at: at(23), price_version: 2 };
      expect(await sqlState(tx, (sp) => draw(sp, here, again))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => draw(sp, here, { ...again, price_version: 1 }))).toBe("none");
    });
  });

  it("doesn't count until the shop says something else of it, its 24 hours aside (spec §6; T2)", async () => {
    await rolledBack(sql, async (tx) => {
      const here = await shop(tx);
      await registered(tx, here.branch, here.variant);
      await follow(tx, here.variant);
      expect(await standing(tx, here, SEEN)).toBe("current");
      const check = await draw(tx, here);
      await down(tx, here);
      expect(await standing(tx, here, SEEN)).toBe("current");
      await record(tx, check, { withdrawn_version: 2 });
      expect(await standing(tx, here, SEEN)).toBe("withdrawn");
      expect(await standing(tx, here, at(24))).toBe("expired");
      await next(tx, here, { confirmed_at: at(4) });
      expect(await standing(tx, here, at(4))).toBe("current");
    });
  });
});
