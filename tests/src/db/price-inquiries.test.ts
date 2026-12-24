// The prices buyers ask for and what shops answer hold the shapes db/migrations/0051_price_inquiries.sql gives
// them, whatever the API sends (spec §6, §26; ADR-071; T1, T2, T17, T24, T59, T72; docs/plans/stage-3-inquiries.md
// section 3): a question for 24 hours, one open for a buyer and a pack, only ever gaining zones; an answer first
// held at version 1, one version up at a time, given while its question is open, taken back as it was given, always
// word for word its last version; and nothing said of either changes or goes. Each test writes its own rows, with
// random ids, in a transaction that is rolled back.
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
/** A time `hours` after the question's. */
const at = (hours: number, ms = 0) => new Date(Date.parse(AT) + hours * 3_600_000 + ms).toISOString();

async function buyer(tx: TransactionSql): Promise<string> {
  const made = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${made}, 1, ${AT}, ${AT})`;
  return made;
}
const ask = async (tx: TransactionSql, user: string, vrt: string, asked = AT, ends?: string): Promise<string> => {
  const made = id("piq");
  await tx`INSERT INTO app.price_inquiry (id, user_id, variant_id, asked_at, expires_at)
           VALUES (${made}, ${user}, ${vrt}, ${asked}, ${ends ?? new Date(Date.parse(asked) + 86_400_000).toISOString()})`;
  return made;
};

interface Said {
  readonly version?: number;
  readonly state?: string;
  readonly amount?: number;
  readonly at?: string;
  readonly catalog?: number;
}
const said = (vrt: string, fields: Said) => ({
  version: fields.version ?? 1,
  state: fields.state ?? "held",
  amount_xof: fields.amount ?? 14_000,
  variant_id: vrt,
  catalog_version: fields.catalog ?? 1,
  answered_at: fields.at ?? AT,
});
async function answer(tx: TransactionSql, inquiry: string, brn: string, vrt: string, fields: Said = {}) {
  const made = id("pra");
  await tx`INSERT INTO app.price_answer ${tx({ id: made, inquiry_id: inquiry, branch_id: brn, ...said(vrt, fields) })}`;
  return made;
}
const change = (tx: TransactionSql, answerId: string, vrt: string, fields: Said) =>
  tx`UPDATE app.price_answer SET ${tx(said(vrt, fields))} WHERE id = ${answerId}`;
const version = (tx: TransactionSql, answerId: string, vrt: string, fields: Said = {}, saidAt?: string) =>
  tx`INSERT INTO app.price_answer_version
     ${tx({
       answer_id: answerId,
       ...said(vrt, fields),
       said_at: saidAt ?? fields.at ?? AT,
       person_id: "usr_awa",
       request_id: "req_1",
     })}`;

/** The error the transaction would meet at its commit, or "none": its deferred checks run now. */
const atCommit = (tx: TransactionSql) =>
  sqlState(tx, async (sp) => {
    await sp`SET CONSTRAINTS ALL IMMEDIATE`;
    await sp`SET CONSTRAINTS ALL DEFERRED`;
  });

/** A question, a branch, and its first answer with its version. */
async function answered(tx: TransactionSql) {
  const [vrt, brn] = [await variant(tx), (await branch(tx)).id];
  const inquiry = await ask(tx, await buyer(tx), vrt);
  const made = await answer(tx, inquiry, brn, vrt);
  await version(tx, made, vrt);
  return { id: made, inquiry, branch: brn, variant: vrt };
}

describe("a price asked for (app.price_inquiry)", () => {
  it("is open 24 hours, one at a time for a buyer and a pack", async () => {
    await rolledBack(sql, async (tx) => {
      const [vrt, other] = [await variant(tx), await variant(tx)];
      const [debby, ben] = [await buyer(tx), await buyer(tx)];
      for (const ends of [at(24, -1), at(24, 1)]) {
        expect(await sqlState(tx, (sp) => ask(sp, debby, vrt, AT, ends)), ends).toBe(CHECK);
      }
      await ask(tx, debby, vrt);
      expect(await sqlState(tx, (sp) => ask(sp, debby, vrt, at(24, -1)))).toBe(REFUSED);
      for (const [who, pack, when] of [
        [ben, vrt, AT],
        [debby, other, AT],
        [debby, vrt, at(24)],
      ] as const) {
        expect(await sqlState(tx, (sp) => ask(sp, who, pack, when)), `${pack} ${when}`).toBe("none");
      }
    });
  });

  it("is kept as asked, and only gains zones, each with the question's own end", async () => {
    await rolledBack(sql, async (tx) => {
      const { id: brn } = await branch(tx);
      const [zone] = await tx<{ id: string }[]>`SELECT zone_id AS id FROM app.branch WHERE id = ${brn}`;
      const inquiry = await ask(tx, await buyer(tx), await variant(tx));
      const add = (added: string, ends: string) => (sp: TransactionSql) =>
        sp`INSERT INTO app.price_inquiry_zone (inquiry_id, zone_id, added_at, expires_at)
           VALUES (${inquiry}, ${zone?.id ?? ""}, ${added}, ${ends})`;
      expect(await sqlState(tx, add(AT, at(25)))).toBe(FOREIGN_KEY);
      expect(await sqlState(tx, add(at(24), at(24)))).toBe(CHECK);
      await add(at(1), at(24))(tx);
      expect(await sqlState(tx, add(at(1), at(24)))).toBe(UNIQUE);
      for (const statement of [
        (sp: TransactionSql) => sp`UPDATE app.price_inquiry SET expires_at = expires_at WHERE id = ${inquiry}`,
        (sp: TransactionSql) => sp`DELETE FROM app.price_inquiry WHERE id = ${inquiry}`,
        (sp: TransactionSql) => sp`UPDATE app.price_inquiry_zone SET added_at = ${AT} WHERE inquiry_id = ${inquiry}`,
        (sp: TransactionSql) => sp`DELETE FROM app.price_inquiry_zone WHERE inquiry_id = ${inquiry}`,
        (sp: TransactionSql) => sp`TRUNCATE app.price_inquiry_zone`,
        (sp: TransactionSql) => sp`TRUNCATE app.price_inquiry CASCADE`,
      ]) {
        expect(await sqlState(tx, statement)).toBe(REFUSED);
      }
    });
  });
});

describe("a shop's private answer (app.price_answer)", () => {
  it("is first held at version 1, one for a question and a branch, while the question is open, at a whole amount", async () => {
    await rolledBack(sql, async (tx) => {
      const [vrt, brn] = [await variant(tx), (await branch(tx)).id];
      const inquiry = await ask(tx, await buyer(tx), vrt);
      const refused = (fields: Said) => sqlState(tx, (sp) => answer(sp, inquiry, brn, vrt, fields));
      expect(await refused({ version: 2 })).toBe(REFUSED);
      expect(await refused({ state: "withdrawn" })).toBe(REFUSED);
      expect(await refused({ at: at(0, -1) })).toBe(REFUSED);
      expect(await refused({ at: at(24) })).toBe(REFUSED);
      expect(await refused({ amount: 0 })).toBe(CHECK);
      expect(await refused({ amount: 1_000_000_001 })).toBe(CHECK);
      expect(await refused({ catalog: 2 })).toBe(FOREIGN_KEY);
      await answer(tx, inquiry, brn, vrt, { at: at(24, -1) });
      expect(await refused({})).toBe(UNIQUE);
    });
  });

  it("goes one version up at a time, given again while the question is open, taken back as it was given", async () => {
    await rolledBack(sql, async (tx) => {
      const made = await answered(tx);
      const refused = (fields: Said) => sqlState(tx, (sp) => change(sp, made.id, made.variant, fields));
      expect(await refused({ version: 1, amount: 13_000 })).toBe(REFUSED);
      expect(await refused({ version: 3, amount: 13_000, at: at(1) })).toBe(REFUSED);
      expect(await refused({ version: 2, amount: 13_000, at: at(0, -1) })).toBe(REFUSED);
      expect(await refused({ version: 2, amount: 13_000, at: at(24) })).toBe(REFUSED);
      expect(await refused({ version: 2, state: "withdrawn", amount: 13_000 })).toBe(REFUSED);
      expect(await refused({ version: 2, state: "withdrawn", at: at(1) })).toBe(REFUSED);
      await change(tx, made.id, made.variant, { version: 2, amount: 13_000, at: at(1) });
      await change(tx, made.id, made.variant, { version: 3, state: "withdrawn", amount: 13_000, at: at(1) });
      expect(await refused({ version: 4, state: "withdrawn", amount: 13_000, at: at(1) })).toBe(REFUSED);
      expect(await refused({ version: 4, amount: 12_000, at: at(2) })).toBe("none");
      const other = (await branch(tx)).id;
      expect(
        await sqlState(
          tx,
          (sp) =>
            sp`UPDATE app.price_answer SET branch_id = ${other}, version = 4, state = 'held' WHERE id = ${made.id}`,
        ),
      ).toBe(REFUSED);
    });
  });

  it("is, at the commit, word for word its last version, and has every one it went through", async () => {
    await rolledBack(sql, async (tx) => {
      const made = await answered(tx);
      expect(await atCommit(tx)).toBe("none");
      const next = { version: 2, amount: 13_000, at: at(1) };
      const refused = (write: (sp: TransactionSql) => Promise<unknown>) =>
        sqlState(tx, async (sp) => {
          await write(sp);
          await sp`SET CONSTRAINTS ALL IMMEDIATE`;
        });
      expect(await refused((sp) => change(sp, made.id, made.variant, next))).toBe(FOREIGN_KEY);
      expect(await refused((sp) => version(sp, made.id, made.variant, next))).toBe(REFUSED);
      expect(await refused((sp) => version(sp, made.id, made.variant, { ...next, version: 3 }))).toBe(REFUSED);
      expect(
        await refused(async (sp) => {
          await change(sp, made.id, made.variant, next);
          await version(sp, made.id, made.variant, { ...next, amount: 13_001 });
        }),
      ).toBe(FOREIGN_KEY);
      await change(tx, made.id, made.variant, next);
      await version(tx, made.id, made.variant, next);
      // Said before it was given: never.
      const back = { ...next, version: 3, state: "withdrawn" };
      await change(tx, made.id, made.variant, back);
      expect(await sqlState(tx, (sp) => version(sp, made.id, made.variant, back, at(1, -1)))).toBe(CHECK);
      await version(tx, made.id, made.variant, back, at(30));
      expect(await atCommit(tx)).toBe("none");
    });
  });

  it("is kept, with everything said of it", async () => {
    await rolledBack(sql, async (tx) => {
      const made = await answered(tx);
      expect(await atCommit(tx)).toBe("none");
      for (const statement of [
        (sp: TransactionSql) => sp`DELETE FROM app.price_answer WHERE id = ${made.id}`,
        (sp: TransactionSql) => sp`DELETE FROM app.price_answer_version WHERE answer_id = ${made.id}`,
        (sp: TransactionSql) =>
          sp`UPDATE app.price_answer_version SET person_id = 'usr_x' WHERE answer_id = ${made.id}`,
        (sp: TransactionSql) => sp`TRUNCATE app.price_answer_version CASCADE`,
      ]) {
        expect(await sqlState(tx, statement)).toBe(REFUSED);
      }
    });
  });
});
