// A price drop Studio showed holds the shape db/migrations/0114_price_drops_shown.sql gives it, whatever the API sends
// (ADR-099, FQ163; T2, T14, T59): of the amount the shop asks now, lower than the one before, once, and for good. Each test
// writes its own rows, with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId as id } from "../random.ts";
import { AT, branch, variant } from "./pack-rows.ts";
import { at, priced, REQUEST } from "./reservation-rows.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const UNIQUE = "23505";
const REFUSED = "23000";

/** A shop's price of a fresh pack, confirmed at `AT`; then what it says next, a version after another. */
async function price(tx: TransactionSql, ...said: readonly object[]): Promise<string> {
  const price = id("prc");
  await priced(tx, { price, branch: (await branch(tx)).id, variant: await variant(tx) });
  for (const change of said) await say(tx, price, change);
  return price;
}
async function say(tx: TransactionSql, price: string, change: object): Promise<void> {
  const amount = "amount_xof" in change ? tx`, amount_version = version + 1` : tx``;
  await tx`UPDATE app.retail_quote SET ${tx({ confirmed_at: at(1), ...change })}, version = version + 1 ${amount}
           WHERE id = ${price}`;
  await tx`
    INSERT INTO app.retail_quote_version (quote_id, version, availability, amount_xof, amount_version, catalog_version,
                                          confirmed_at, person_id, request_id)
    SELECT id, version, availability, amount_xof, amount_version, catalog_version, confirmed_at, 'usr_awa', ${REQUEST}
    FROM app.retail_quote WHERE id = ${price}`;
}
const shown = (tx: TransactionSql, price: string, fields: object = {}) =>
  sqlState(
    tx,
    (sp) =>
      sp`INSERT INTO app.price_drop_shown ${sp({
        ...{ price_id: price, amount_version: 2, shown_by: "usr_admin", request_id: REQUEST, shown_at: at(2) },
        ...fields,
      })}`,
  );

describe("a price drop Studio showed (app.price_drop_shown)", () => {
  it("is of the amount the shop asks now, under the one before, once", async () => {
    await rolledBack(sql, async (tx) => {
      const low = await price(tx, { amount_xof: 100 });
      expect(await shown(tx, low, { amount_version: 1 })).toBe(REFUSED);
      expect(await shown(tx, low, { shown_at: AT })).toBe(REFUSED);
      expect(await shown(tx, low)).toBe("none");
      expect(await shown(tx, low)).toBe(UNIQUE);
      // Never one the shop raised, says out, or has only asked one amount for.
      expect(await shown(tx, await price(tx, { amount_xof: 900_000 }))).toBe(REFUSED);
      expect(await shown(tx, await price(tx, { amount_xof: 100 }, { availability: "unavailable" }))).toBe(REFUSED);
      expect(await shown(tx, await price(tx), { amount_version: 1 })).toBe(REFUSED);
      expect(await shown(tx, id("prc"))).toBe(REFUSED);
      // Confirmed again since, it's still that amount.
      const again = await price(tx, { amount_xof: 100 }, { confirmed_at: at(2) });
      expect(await shown(tx, again)).toBe("none");
    });
  });

  it("is kept as it was", async () => {
    await rolledBack(sql, async (tx) => {
      const low = await price(tx, { amount_xof: 100 });
      expect(await shown(tx, low)).toBe("none");
      const state = (statement: Parameters<typeof sqlState>[1]) => sqlState(tx, statement);
      expect(
        await state((sp) => sp`UPDATE app.price_drop_shown SET shown_by = 'usr_other' WHERE price_id = ${low}`),
      ).toBe(REFUSED);
      expect(await state((sp) => sp`DELETE FROM app.price_drop_shown WHERE price_id = ${low}`)).toBe(REFUSED);
    });
  });
});
