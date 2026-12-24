// A shop's daily prices hold the shapes db/migrations/0050_retail_quotes.sql gives them, whatever the API sends
// (spec §26; cat §9.2; ADR-071; T2, T24, T59, T64, T72; docs/plans/stage-3-confirm-prices.md section 2): one
// row per branch and pack, first in stock at version 1, one version up at a time, the amount's version moving
// with the amount alone, always word for word its last version; and nothing said of a price changes or goes.
// Then whether guests read a branch's storefront (`app.branch_published`; FQ88). Each test writes its own
// rows, with random ids, in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId as id } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-24T08:40:00Z";
const LATER = "2026-12-25T08:40:00Z";
const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
const FOREIGN_KEY = "23503";

/** A published variant, its entry's version 1 (as branch-products.test.ts makes one); its id. */
async function variant(tx: TransactionSql): Promise<string> {
  const [cat, prd, vrt] = [id("cat"), id("prd"), id("var")];
  await tx`INSERT INTO app.category (id, name, active, created_at, updated_at)
           VALUES (${cat}, ${`Rayon ${cat}`}, true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
           VALUES (${cat}, 1, 'draft', '[]'::jsonb, ${AT}, 'usr_admin')`;
  await tx`UPDATE app.category_schema SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
           WHERE category_id = ${cat}`;
  await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
           VALUES (${prd}, ${cat}, 'Riz', ${`riz ${prd.slice(-6).toLowerCase()}`}, ${AT})`;
  await tx`
    INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                             created_at, updated_at)
    VALUES (${vrt}, ${prd}, ${`Riz · ${vrt}`}, 1, '[]'::jsonb, ${id("key")}, 'riz', 'active', 1, ${AT}, ${AT})`;
  await tx`SELECT app.adopt_catalog_variant(${vrt}, ${AT}, NULL)`;
  return vrt;
}

/** A merchant's branch, made at `made`; the two ids. */
async function branch(tx: TransactionSql, made = AT): Promise<{ id: string; merchant: string }> {
  const [loc, zon, mer, brn] = [id("loc"), id("zon"), id("mer"), id("brn")];
  await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
           VALUES (${loc}, ${`Ville ${loc}`}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
           VALUES (${zon}, ${loc}, 'Gounghin', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
           VALUES (${mer}, 'Maison Awa', '+22670123456', 1, ${AT}, ${AT})`;
  await tx`
    INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                            created_at, updated_at)
    VALUES (${brn}, ${mer}, ${id("bq")}, 'Maison Awa', ${zon}, ${loc}, 'Rue 12', '[]'::jsonb, 1, ${made}, ${made})`;
  return { id: brn, merchant: mer };
}

interface Said {
  readonly version?: number;
  readonly availability?: string;
  readonly amount?: number;
  readonly amountVersion?: number;
  readonly catalog?: number;
  readonly at?: string;
}
const said = (fields: Said) => ({
  version: fields.version ?? 1,
  availability: fields.availability ?? "in_stock",
  amount_xof: fields.amount ?? 13_900,
  amount_version: fields.amountVersion ?? 1,
  catalog_version: fields.catalog ?? 1,
  confirmed_at: fields.at ?? AT,
});

/** A price's row, first confirmed in stock at 13 900 F unless `fields` say otherwise; its id. */
async function quote(tx: TransactionSql, brn: string, vrt: string, fields: Said = {}): Promise<string> {
  const made = id("prc");
  await tx`INSERT INTO app.retail_quote ${tx({ id: made, branch_id: brn, variant_id: vrt, ...said(fields) })}`;
  return made;
}
const change = (tx: TransactionSql, quoteId: string, fields: Said) =>
  tx`UPDATE app.retail_quote SET ${tx(said(fields))} WHERE id = ${quoteId}`;
const version = (tx: TransactionSql, quoteId: string, fields: Said = {}) =>
  tx`INSERT INTO app.retail_quote_version
     ${tx({ quote_id: quoteId, ...said(fields), person_id: "usr_awa", request_id: "req_1" })}`;

/** The error the transaction would meet at its commit, or "none": its deferred checks run now. */
const atCommit = (tx: TransactionSql) =>
  sqlState(tx, async (sp) => {
    await sp`SET CONSTRAINTS ALL IMMEDIATE`;
    await sp`SET CONSTRAINTS ALL DEFERRED`;
  });

/** A price confirmed once, with its version. */
async function priced(tx: TransactionSql): Promise<{ id: string; branch: string; variant: string }> {
  const [brn, vrt] = [(await branch(tx)).id, await variant(tx)];
  const made = await quote(tx, brn, vrt);
  await version(tx, made);
  return { id: made, branch: brn, variant: vrt };
}

describe("a shop's price (app.retail_quote)", () => {
  it("is made in stock at version 1, one per branch and pack, of a version the catalog has, at a whole amount", async () => {
    await rolledBack(sql, async (tx) => {
      const [brn, vrt] = [(await branch(tx)).id, await variant(tx)];
      const refused = (fields: Said) => sqlState(tx, (sp) => quote(sp, brn, vrt, fields));
      expect(await refused({ version: 2 })).toBe(REFUSED);
      expect(await refused({ availability: "unavailable" })).toBe(REFUSED);
      expect(await refused({ version: 2, amountVersion: 2 })).toBe(REFUSED);
      expect(await refused({ amount: 0 })).toBe(CHECK);
      expect(await refused({ amount: 1_000_000_001 })).toBe(CHECK);
      expect(await refused({ catalog: 2 })).toBe(FOREIGN_KEY);
      const made = await quote(tx, brn, vrt);
      await version(tx, made);
      expect(await atCommit(tx)).toBe("none");
      expect(await refused({})).toBe(UNIQUE);
    });
  });

  it("goes one version up at a time, never back in time, its amount's version with the amount alone, and keeps its branch and pack", async () => {
    await rolledBack(sql, async (tx) => {
      const { id: made, branch: brn } = await priced(tx);
      const refused = (fields: Said) => sqlState(tx, (sp) => change(sp, made, fields));
      expect(await refused({ version: 1, at: LATER })).toBe(REFUSED);
      expect(await refused({ version: 3, at: LATER })).toBe(REFUSED);
      expect(await refused({ version: 2, at: "2026-12-24T08:39:59.999999Z" })).toBe(REFUSED);
      // The same amount is no new amount; another one is; an unavailability keeps the one it takes down.
      expect(await refused({ version: 2, amountVersion: 2 })).toBe(REFUSED);
      expect(await refused({ version: 2, amount: 14_000 })).toBe(REFUSED);
      expect(await refused({ version: 2, amount: 14_000, amountVersion: 2, availability: "unavailable" })).toBe(
        REFUSED,
      );
      for (const next of [
        { version: 2, at: LATER },
        { version: 3, amount: 14_000, amountVersion: 3, at: LATER },
        { version: 4, amount: 14_000, amountVersion: 3, availability: "unavailable", at: LATER },
        { version: 5, amount: 14_000, amountVersion: 3, at: LATER },
      ]) {
        await change(tx, made, next);
        await version(tx, made, next);
        expect(await atCommit(tx)).toBe("none");
      }
      const [other, elsewhere] = [await variant(tx), (await branch(tx)).id];
      for (const moved of [{ variant_id: other }, { branch_id: elsewhere }, { id: id("prc") }]) {
        expect(
          await sqlState(
            tx,
            (sp) => sp`UPDATE app.retail_quote SET ${sp(moved)}, version = 6 WHERE branch_id = ${brn}`,
          ),
        ).toBe(REFUSED);
      }
    });
  });

  it("is, at the commit, word for word its last version", async () => {
    await rolledBack(sql, async (tx) => {
      const [brn, vrt] = [(await branch(tx)).id, await variant(tx)];
      const unsaid = await sqlState(tx, async (sp) => {
        await quote(sp, brn, vrt);
        await sp`SET CONSTRAINTS ALL IMMEDIATE`;
      });
      expect(unsaid).toBe(FOREIGN_KEY);
      for (const different of [
        { amount: 14_000 },
        { availability: "unavailable" },
        { at: LATER },
        { amountVersion: 2 },
        { catalog: 2 },
      ]) {
        const told = await sqlState(tx, async (sp) => {
          await version(sp, await quote(sp, brn, vrt), different);
          await sp`SET CONSTRAINTS ALL IMMEDIATE`;
        });
        expect(told, JSON.stringify(different)).toBe(FOREIGN_KEY);
      }
      // Nor is anything said of a price that isn't there.
      expect(await sqlState(tx, (sp) => version(sp, id("prc")))).toBe(FOREIGN_KEY);
    });
  });

  it("has every version it went through, one after another, and none it never had", async () => {
    await rolledBack(sql, async (tx) => {
      const { id: made } = await priced(tx);
      // Two versions up, the first of them unsaid; or said, with the price left where it was.
      const skipped = await sqlState(tx, async (sp) => {
        await change(sp, made, { version: 2, at: LATER });
        await change(sp, made, { version: 3, at: LATER });
        await version(sp, made, { version: 3, at: LATER });
      });
      expect(skipped).toBe(REFUSED);
      const stray = await sqlState(tx, async (sp) => {
        await version(sp, made, { version: 2, at: LATER });
        await sp`SET CONSTRAINTS ALL IMMEDIATE`;
      });
      expect(stray).toBe(REFUSED);
      const [elsewhere, pack] = [(await branch(tx)).id, await variant(tx)];
      expect(await sqlState(tx, async (sp) => version(sp, await quote(sp, elsewhere, pack), { version: 2 }))).toBe(
        REFUSED,
      );
      // Two in one transaction, each said, pass.
      for (const next of [
        { version: 2, at: LATER },
        { version: 3, amount: 14_000, amountVersion: 3, at: LATER },
      ]) {
        await change(tx, made, next);
        await version(tx, made, next);
      }
      expect(await atCommit(tx)).toBe("none");
    });
  });

  it("is kept, with everything said of it", async () => {
    await rolledBack(sql, async (tx) => {
      const { id: made } = await priced(tx);
      expect(await atCommit(tx)).toBe("none");
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.retail_quote WHERE id = ${made}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.retail_quote_version WHERE quote_id = ${made}`)).toBe(
        REFUSED,
      );
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.retail_quote_version SET person_id = 'usr_x' WHERE quote_id = ${made}`,
        ),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.retail_quote_version CASCADE`)).toBe(REFUSED);
    });
  });
});

describe("whether guests read a branch's storefront (app.branch_published; spec §18; FQ88)", () => {
  it("asks its merchant's verification, approved or restricted, and the branch there when Studio decided it", async () => {
    await rolledBack(sql, async (tx) => {
      const published = async (which: string) => {
        const [row] = await tx<{ published: boolean }[]>`SELECT app.branch_published(${which}) AS published`;
        return row?.published;
      };
      /** A branch made at `made`, its merchant's verification `status`, made at 08:40 and decided at `decided`. */
      const one = async (status: string, made: string, decided: string | null) => {
        const at = await branch(tx, made);
        const permitted = status === "approved" || status === "restricted" ? ["answer_requests"] : [];
        await tx`
          INSERT INTO app.verification ${tx({
            id: id("ver"),
            merchant_id: at.merchant,
            status,
            permitted_activities: permitted,
            requested_items: tx.json([]),
            version: 1,
            decided_at: decided,
            created_at: AT,
            updated_at: AT,
          })}`;
        return published(at.id);
      };
      const before = "2026-12-24T08:39:59.999999Z";
      const after = "2026-12-24T08:40:00.000001Z";
      for (const status of ["approved", "restricted"]) {
        expect(await one(status, before, AT), status).toBe(true);
        expect(await one(status, AT, AT), status).toBe(true);
        expect(await one(status, after, AT), status).toBe(false);
        // Decided again since, with the branch there.
        expect(await one(status, after, LATER), status).toBe(true);
        // Approved with no decision recorded, dev's seed: when the verification was made.
        expect(await one(status, AT, null), status).toBe(true);
        expect(await one(status, after, null), status).toBe(false);
      }
      for (const status of ["draft", "submitted", "needs_information", "rejected"]) {
        expect(await one(status, before, null), status).toBe(false);
      }
      const unverified = (await branch(tx)).id;
      expect(await published(unverified)).toBe(false);
      // Nor does one with no verification at all show a price.
      expect([...(await tx`SELECT * FROM app.prices_shown(ARRAY[${unverified}]::app.id[])`)]).toEqual([
        { branch_id: unverified, shown: "not_permitted" },
      ]);
      expect(await published(id("brn"))).toBe(false);
    });
  });
});
