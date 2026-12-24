// What a purchase saved holds the shape db/migrations/0055_savings.sql gives it, whatever the API sends (spec §20; T45,
// T59; FQ109; docs/plans/stage-3-savings.md section 2): the evidence is the same pack's price, new, in stock, that
// counted at another merchant's shop when the buyer reserved; the saving is its purchase's, from that evidence and what
// was paid; each once, and never changed. Each test writes its own rows, with random ids, in a transaction that is
// rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId as id } from "../random.ts";
import { AT, branch, variant } from "./pack-rows.ts";
import { at, PRICE, priced, REQUEST, row, world, type World } from "./reservation-rows.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
const HANDED = at(2);

/** Another merchant's price of the pack, or of `of`, confirmed at `AT`; its id. */
async function elsewhere(tx: TransactionSql, w: World, of = w.variant): Promise<string> {
  const price = id("prc");
  await priced(tx, { price, branch: (await branch(tx)).id, variant: of });
  return price;
}
/** Keeps `price` as what the reservation is measured against. */
const refer = (tx: TransactionSql, reservation: string, price: string, version = 1) => tx`
  INSERT INTO app.price_reference (reservation_id, price_id, price_version, shop_name, zone_id, zone_name)
  SELECT ${reservation}, ${price}, ${version}, b.name, z.id, z.name
  FROM app.retail_quote q JOIN app.branch b ON b.id = q.branch_id JOIN app.zone z ON z.id = b.zone_id
  WHERE q.id = ${price}`;

/** The reservation's purchase, of two units, handed over at `HANDED`; its id. */
async function handedOver(tx: TransactionSql, w: World, reservation: string): Promise<string> {
  const purchase = id("pur");
  const due = 2 * PRICE;
  await tx`INSERT INTO app.purchase (id, reservation_id, reference, amount_due_xof, state, created_at)
           VALUES (${purchase}, ${reservation}, 'K4M7-QX2P', ${due}, 'pending', ${at(0, 60_000)})`;
  await tx`
    INSERT INTO app.redemption (id, purchase_id, reservation_id, branch_id, branch_name, zone_id, zone_name, grant_id,
                                role, paid_at_counter_xof, paid_online_xof, outstanding_xof,
                                counter_receipt_reference, request_id, handed_over_at)
    SELECT ${id("rdm")}, ${purchase}, ${reservation}, b.id, b.name, z.id, z.name, 'grt_x', 'owner', ${due}, 0, 0,
           'Reçu 0007', ${REQUEST}, ${HANDED}
    FROM app.branch b JOIN app.zone z ON z.id = b.zone_id WHERE b.id = ${w.branch}`;
  return purchase;
}
const save = (tx: TransactionSql, purchase: string, r: Readonly<Record<string, unknown>> = {}) => tx`
  INSERT INTO app.saving ${tx({
    purchase_id: purchase,
    calculation: 1,
    reference_xof: 2 * PRICE,
    paid_xof: 2 * PRICE,
    saved_xof: 0,
    recorded_at: HANDED,
    ...r,
  })}`;

describe("what a reservation is measured against (app.price_reference)", () => {
  it("is another merchant's price of the pack, in stock, that counted then, once", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const reserved = await row(w, "daily_price")(tx);
      const refused = (price: string, version = 1) => sqlState(tx, (sp) => refer(sp, reserved, price, version));
      expect(await refused(w.price)).toBe(REFUSED);
      expect(await refused(await elsewhere(tx, w, await variant(tx)))).toBe(REFUSED);
      const other = await elsewhere(tx, w);
      expect(await refused(other, 2)).toBe(REFUSED);
      // Another branch of the reservation's own merchant isn't another shop (FQ109).
      const [own, sister] = [id("prc"), id("brn")];
      await tx`
        INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                                created_at, updated_at)
        SELECT ${sister}, merchant_id, ${id("bq")}, 'Maison Awa 2', zone_id, locality_id, address, hours, 1, created_at,
               updated_at
        FROM app.branch WHERE id = ${w.branch}`;
      await priced(tx, { price: own, branch: sister, variant: w.variant });
      expect(await refused(own)).toBe(REFUSED);
      await refer(tx, reserved, other);
      expect(await refused(other)).toBe(UNIQUE);
    });
  });

  it("isn't a price the shop took down, one past its 24 hours, or one from after, those instants excluded (T2)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const reserved = await row(w, "daily_price")(tx);
      const gone = await elsewhere(tx, w);
      const down = { version: 2, availability: "unavailable", amount_xof: PRICE, amount_version: 1 };
      await tx`UPDATE app.retail_quote SET ${tx({ ...down, confirmed_at: at(0, 1_000) })} WHERE id = ${gone}`;
      await tx`INSERT INTO app.retail_quote_version ${tx({
        ...{ quote_id: gone, ...down, catalog_version: 1, confirmed_at: at(0, 1_000) },
        ...{ person_id: "usr_awa", request_id: REQUEST },
      })}`;
      expect(await sqlState(tx, (sp) => refer(sp, reserved, gone, 2))).toBe(REFUSED);
      // Confirmed exactly 24 hours before the reservation, a millisecond later; just under a minute after it, as it's
      // being made; and a minute after.
      for (const [hours, ms, state] of [
        [-24, 0, REFUSED],
        [-24, 1, "none"],
        [0, 59_999, "none"],
        [0, 60_000, REFUSED],
      ] as const) {
        const [who, price] = [id("usr"), id("prc")];
        await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${who}, 1, ${AT}, ${AT})`;
        const theirs = await row(w, "daily_price", { user_id: who })(tx);
        const confirmed = at(hours, 60_000 + ms);
        await priced(tx, { price, branch: (await branch(tx)).id, variant: w.variant }, confirmed);
        expect(await sqlState(tx, (sp) => refer(sp, theirs, price)), confirmed).toBe(state);
      }
    });
  });

  it("is kept as it was", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const reserved = await row(w, "price_answer")(tx);
      await refer(tx, reserved, await elsewhere(tx, w));
      for (const change of [
        (sp: TransactionSql) => sp`UPDATE app.price_reference SET shop_name = 'X' WHERE reservation_id = ${reserved}`,
        (sp: TransactionSql) => sp`DELETE FROM app.price_reference WHERE reservation_id = ${reserved}`,
        (sp: TransactionSql) => sp`TRUNCATE app.price_reference`,
      ])
        expect(await sqlState(tx, change)).toBe(REFUSED);
    });
  });
});

describe("what a purchase saved (app.saving)", () => {
  it("is its evidence for the units collected, less what was paid, never below zero, once and for good", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const reserved = await row(w, "daily_price", { quantity: 2 })(tx);
      await refer(tx, reserved, await elsewhere(tx, w));
      const purchase = await handedOver(tx, w, reserved);
      const refused = (r: Readonly<Record<string, unknown>>) => sqlState(tx, (sp) => save(sp, purchase, r));
      expect(await refused({ reference_xof: PRICE })).toBe(REFUSED);
      expect(await refused({ reference_xof: 2 * PRICE + 500, saved_xof: 500 })).toBe(REFUSED);
      expect(await refused({ paid_xof: PRICE, saved_xof: PRICE })).toBe(REFUSED);
      expect(await refused({ saved_xof: 500 })).toBe(CHECK);
      expect(await refused({ calculation: 2 })).toBe(CHECK);
      expect(await refused({ recorded_at: at(3) })).toBe(REFUSED);
      await save(tx, purchase);
      expect(await refused({})).toBe(UNIQUE);
      for (const change of [
        (sp: TransactionSql) => sp`UPDATE app.saving SET recorded_at = ${at(3)} WHERE purchase_id = ${purchase}`,
        (sp: TransactionSql) => sp`DELETE FROM app.saving WHERE purchase_id = ${purchase}`,
        (sp: TransactionSql) => sp`TRUNCATE app.saving`,
      ])
        expect(await sqlState(tx, change)).toBe(REFUSED);
    });
  });

  it("needs its evidence and the handover", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const reserved = await row(w, "daily_price", { quantity: 2 })(tx);
      const purchase = await handedOver(tx, w, reserved);
      expect(await sqlState(tx, (sp) => save(sp, purchase))).toBe(REFUSED);
      // And one with its evidence, not handed over.
      const [other, waiting] = [await row(w, "daily_price", { user_id: w.other, quantity: 2 })(tx), id("pur")];
      await refer(tx, other, await elsewhere(tx, w));
      await tx`INSERT INTO app.purchase (id, reservation_id, reference, amount_due_xof, state, created_at)
               VALUES (${waiting}, ${other}, 'K4M7-QX2R', ${2 * PRICE}, 'pending', ${at(0, 60_000)})`;
      expect(await sqlState(tx, (sp) => save(sp, waiting))).toBe(REFUSED);
    });
  });
});
