// What migration 0044 keeps for Studio's demand pages holds its shapes, whatever the API sends
// (docs/plans/stage-2a-studio-ai.md section 4; ai §17; cat §13.3; FQ94, FQ102; T13, T59, T68): a term
// searched in vain, by a hash, its month and category, its words folded and without a digit; an account's
// search of it, both hashed, once a day; a shop's report that a request isn't for it, once per branch and
// request, kept as received and without who sent it; an attempt the predicate refused, hashed, once a day.
// Row-level security is on, as on every `app` table
// (closed.test.ts). Each test writes its own rows in a transaction that is rolled back.
import { randomBytes } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const DAY = "2026-12-02";
const CHECK = "23514";
const UNIQUE = "23505";
const FOREIGN = "23503";
const REFUSED = "23000";

const columnsOf = async (tx: TransactionSql, table: string) =>
  (
    await tx<{ name: string }[]>`
      SELECT column_name AS name FROM information_schema.columns
      WHERE table_schema = 'app' AND table_name = ${table} ORDER BY ordinal_position`
  ).map((row) => row.name);

const MONTH = "2026-12-01";
const termed =
  (made: { key?: Buffer; month?: string; category?: string | null; term?: string | null } = {}) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.unmet_term (key, month, category_id, term)
       VALUES (${made.key ?? randomBytes(32)}, ${made.month ?? MONTH}, ${made.category ?? null}, ${made.term ?? null})`;

describe("app.unmet_term", () => {
  it("keeps a hash, a month, a category and the words once there are any, and nothing else", async () => {
    await rolledBack(sql, async (tx) => {
      expect(await columnsOf(tx, "unmet_term")).toEqual(["key", "month", "category_id", "term"]);
      const key = randomBytes(32);
      await termed({ key })(tx);
      expect(await sqlState(tx, termed({ key }))).toBe(UNIQUE);
      await termed({ term: "ventilateur sur pied" })(tx);
      await termed({ term: "b".repeat(80) })(tx);
      expect(await sqlState(tx, termed({ key: Buffer.from("ventilateur") }))).toBe(CHECK);
      expect(await sqlState(tx, termed({ month: DAY }))).toBe(CHECK);
      expect(await sqlState(tx, termed({ category: randomId("cat") }))).toBe(FOREIGN);
    });
  });

  it("refuses words that aren't folded, hold a digit or pass 80 characters", async () => {
    await rolledBack(sql, async (tx) => {
      for (const term of ["", " lampe", "lampe ", "lampe  bleue", "Lampe", "télé", "tele 43", "a-b", "b".repeat(81)])
        expect(await sqlState(tx, termed({ term })), term).toBe(CHECK);
    });
  });
});

describe("app.unmet_search", () => {
  it("keeps a term's search by a hashed account once a day, and goes with its term", async () => {
    await rolledBack(sql, async (tx) => {
      expect(await columnsOf(tx, "unmet_search")).toEqual(["term_key", "account", "day"]);
      const [key, account] = [randomBytes(32), randomBytes(32)];
      const searched = (who: Buffer, day: string, what: Buffer) => (sp: TransactionSql) =>
        sp`INSERT INTO app.unmet_search (term_key, account, day) VALUES (${what}, ${who}, ${day})`;
      await termed({ key })(tx);
      await searched(account, DAY, key)(tx);
      await searched(account, "2026-12-03", key)(tx);
      await searched(randomBytes(32), DAY, key)(tx);
      expect(await sqlState(tx, searched(account, DAY, key))).toBe(UNIQUE);
      expect(await sqlState(tx, searched(Buffer.from("usr_awa"), DAY, key))).toBe(CHECK);
      expect(await sqlState(tx, searched(account, DAY, randomBytes(32)))).toBe(FOREIGN);
      await tx`DELETE FROM app.unmet_term WHERE key = ${key}`;
      expect(await tx`SELECT 1 FROM app.unmet_search WHERE term_key = ${key}`).toHaveLength(0);
    });
  });
});

describe("app.irrelevant_report", () => {
  it("names a request, a branch and an instant, never who sent it, and nothing that isn't there", async () => {
    await rolledBack(sql, async (tx) => {
      expect(await columnsOf(tx, "irrelevant_report")).toEqual(["id", "intent_id", "branch_id", "created_at"]);
      expect(
        await sqlState(
          tx,
          (sp) => sp`INSERT INTO app.irrelevant_report (id, intent_id, branch_id, created_at)
                     VALUES (${randomId("rpt")}, ${randomId("int")}, ${randomId("brn")}, ${AT})`,
        ),
      ).toBe(FOREIGN);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.irrelevant_report`)).toBe(REFUSED);
    });
  });
});

describe("app.eligibility_denial", () => {
  it("keeps a day and a hash alone, once", async () => {
    await rolledBack(sql, async (tx) => {
      expect(await columnsOf(tx, "eligibility_denial")).toEqual(["day", "attempt"]);
      const refused = (attempt: Buffer) => (sp: TransactionSql) =>
        sp`INSERT INTO app.eligibility_denial (day, attempt) VALUES ('2599-01-01', ${attempt})`;
      const attempt = randomBytes(32);
      await refused(attempt)(tx);
      await refused(randomBytes(32))(tx);
      expect(await sqlState(tx, refused(attempt))).toBe(UNIQUE);
      expect(await sqlState(tx, refused(Buffer.from("brn_a")))).toBe(CHECK);
    });
  });
});
