// The packs Le Prix du Jour follows hold the shapes db/migrations/0049_daily_packs.sql gives them, whatever
// the API sends (cat §9.3; ADR-071; T24, T54, T59; docs/plans/stage-3-followed-packs.md section 1): a pack's
// changes are numbered from 1, each start followed by an end; it's followed exactly when its last change
// started it, and only while its variant is active; and nothing of it changes or goes once written. Each test writes its own rows, with random ids, in a transaction that
// is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId as id } from "../random.ts";
import { branch as shopBranch } from "./pack-rows.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-24T08:40:00Z";
const LATER = "2026-12-24T09:40:00Z";
const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
const FOREIGN_KEY = "23503";
const REASON = "Comparé dans les boutiques de Gounghin";

/** An active variant of Stage 1's; its id. */
async function variant(tx: TransactionSql): Promise<string> {
  const [cat, product, made] = [id("cat"), id("prd"), id("var")];
  await tx`INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
           VALUES (${cat}, ${`Rayon ${id("n")}`}, NULL, true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
           VALUES (${product}, ${cat}, 'Riz', ${`riz ${product.slice(4)}`}, ${AT})`;
  await tx`INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status,
                                    version, created_at, updated_at)
           VALUES (${made}, ${product}, ${`Riz ${made}`}, 1, '[]'::jsonb, ${`key ${made}`}, 'riz', 'active', 1, ${AT}, ${AT})`;
  return made;
}

interface Change {
  readonly number?: number;
  readonly change?: string;
  readonly preview?: string | null;
  readonly reason?: string;
  readonly at?: string;
}

/** A change of the variant's following, its first start unless `fields` says otherwise; its id. */
async function change(tx: TransactionSql, variantId: string, fields: Change = {}): Promise<string> {
  const made = id("dpc");
  await tx`
    INSERT INTO app.daily_pack_change (id, variant_id, number, change, preview_id, reason, operator_id, changed_at)
    VALUES (${made}, ${variantId}, ${fields.number ?? 1}, ${fields.change ?? "followed"}, ${fields.preview ?? null},
            ${fields.reason ?? REASON}, 'usr_admin', ${fields.at ?? AT})`;
  return made;
}

const pack = (tx: TransactionSql, variantId: string, changeId: string, at = AT) =>
  tx`INSERT INTO app.daily_pack (variant_id, change_id, followed_since) VALUES (${variantId}, ${changeId}, ${at})`;

async function preview(tx: TransactionSql, variantId: string, changeId: string): Promise<string> {
  const made = id("dpp");
  await tx`
    INSERT INTO app.daily_pack_stop_preview (id, operator_id, variant_id, change_id, registrations, created_at, expires_at)
    VALUES (${made}, 'usr_admin', ${variantId}, ${changeId}, 0, ${AT}, ${LATER})`;
  return made;
}

/** A variant followed; its id and the change that started it. */
async function followed(tx: TransactionSql): Promise<{ id: string; start: string }> {
  const made = await variant(tx);
  const start = await change(tx, made);
  await pack(tx, made, start);
  return { id: made, start };
}

/** The error the transaction would meet at its commit, or none: its deferred checks run now. */
const atCommit = (tx: TransactionSql) =>
  sqlState(tx, async (sp) => {
    await sp`SET CONSTRAINTS ALL IMMEDIATE`;
    await sp`SET CONSTRAINTS ALL DEFERRED`;
  });

describe("a pack's starts and ends (app.daily_pack_change)", () => {
  it("are numbered one after the other, a start then an end, a stop from its preview", async () => {
    await rolledBack(sql, async (tx) => {
      const { id: made, start } = await followed(tx);
      const seen = await preview(tx, made, start);
      const refused = (fields: Change) => sqlState(tx, (sp) => change(sp, made, fields));
      expect(await refused({ number: 3 })).toBe(REFUSED);
      expect(await refused({ number: 1 })).toBe(REFUSED);
      expect(await refused({ number: 2 })).toBe(CHECK); // started twice
      expect(await refused({ number: 2, change: "stopped" })).toBe(CHECK); // a stop without its preview
      expect(await refused({ number: 2, change: "archived", preview: seen })).toBe(CHECK);
      expect(await refused({ number: 2, change: "stopped", preview: id("dpp") })).toBe(FOREIGN_KEY);
      const another = await followed(tx);
      const theirs = await preview(tx, another.id, another.start);
      expect(await refused({ number: 2, change: "stopped", preview: theirs })).toBe(FOREIGN_KEY); // another pack's
      expect(await refused({ number: 2, change: "archived", reason: "" })).toBe(CHECK);
      await change(tx, made, { number: 2, change: "stopped", preview: seen, at: LATER });
      await tx`DELETE FROM app.daily_pack WHERE variant_id = ${made}`;
      expect(await atCommit(tx)).toBe("none");
      // A first change is a start.
      const other = await variant(tx);
      expect(await sqlState(tx, (sp) => change(sp, other, { change: "archived" }))).toBe(CHECK);
    });
  });

  it("are Studio's, with a reason, or a shop's first price, once and before anyone else's (0106)", async () => {
    await rolledBack(sql, async (tx) => {
      const { id: branch } = await shopBranch(tx);
      const opened = (
        variantId: string,
        fields: Partial<Record<"number" | "change" | "operator" | "reason", unknown>>,
      ) =>
        sqlState(
          tx,
          (sp) => sp`
            INSERT INTO app.daily_pack_change (id, variant_id, number, change, reason, operator_id, branch_id, changed_at)
            VALUES (${id("dpc")}, ${variantId}, ${(fields.number as number | undefined) ?? 1},
                    ${(fields.change as string | undefined) ?? "followed"}, ${(fields.reason as string | undefined) ?? null},
                    ${(fields.operator as string | undefined) ?? null}, ${branch}, ${LATER})`,
        );
      const made = await variant(tx);
      expect(await opened(made, { operator: "usr_admin" })).toBe(CHECK); // both a shop's and Studio's
      expect(await opened(made, { reason: REASON })).toBe(CHECK);
      expect(await opened(made, {})).toBe("none");
      // Nobody's.
      const other = await variant(tx);
      expect(
        await sqlState(
          tx,
          (sp) => sp`INSERT INTO app.daily_pack_change (id, variant_id, number, change, changed_at)
                     VALUES (${id("dpc")}, ${other}, 1, 'followed', ${AT})`,
        ),
      ).toBe(CHECK);
      // What Studio stopped, no shop starts again.
      const { id: stopped, start } = await followed(tx);
      await change(tx, stopped, {
        number: 2,
        change: "stopped",
        preview: await preview(tx, stopped, start),
        at: LATER,
      });
      expect(await opened(stopped, { number: 3 })).toBe(CHECK);
      expect(await opened(await variant(tx), { change: "archived" })).toBe(CHECK);
    });
  });

  it("are written once, as the previews are", async () => {
    await rolledBack(sql, async (tx) => {
      const { id: made, start } = await followed(tx);
      const seen = await preview(tx, made, start);
      expect(await atCommit(tx)).toBe("none"); // a truncate waits for no check still pending
      for (const write of [
        (sp: TransactionSql) => sp`UPDATE app.daily_pack_change SET reason = 'Autre' WHERE id = ${start}`,
        (sp: TransactionSql) => sp`DELETE FROM app.daily_pack_change WHERE id = ${start}`,
        (sp: TransactionSql) => sp`TRUNCATE app.daily_pack_change CASCADE`,
        (sp: TransactionSql) => sp`TRUNCATE app.daily_pack`,
        (sp: TransactionSql) => sp`UPDATE app.daily_pack SET followed_since = ${LATER} WHERE variant_id = ${made}`,
        (sp: TransactionSql) => sp`UPDATE app.daily_pack_stop_preview SET registrations = 4 WHERE id = ${seen}`,
      ])
        expect(await sqlState(tx, write)).toBe(REFUSED);
    });
  });
});

describe("the packs followed now (app.daily_pack)", () => {
  it("are those whose last change started them, checked at the commit", async () => {
    await rolledBack(sql, async (tx) => {
      const started = await variant(tx);
      const start = await change(tx, started);
      expect(await atCommit(tx)).toBe(REFUSED); // started, with no pack's row
      expect(await sqlState(tx, (sp) => pack(sp, started, start, LATER))).toBe(FOREIGN_KEY); // another time
      const other = await variant(tx);
      expect(await sqlState(tx, (sp) => pack(sp, other, start))).toBe(FOREIGN_KEY); // another's change
      await pack(tx, started, start);
      expect(await atCommit(tx)).toBe("none");
      expect(await sqlState(tx, (sp) => pack(sp, started, start))).toBe(UNIQUE);
    });
    await rolledBack(sql, async (tx) => {
      const { id: made } = await followed(tx);
      await tx`DELETE FROM app.daily_pack WHERE variant_id = ${made}`;
      expect(await atCommit(tx)).toBe(REFUSED); // gone without its end
    });
    await rolledBack(sql, async (tx) => {
      const { id: made } = await followed(tx);
      await change(tx, made, { number: 2, change: "archived", at: LATER });
      expect(await atCommit(tx)).toBe(REFUSED); // ended, its row still there
    });
  });

  it("are of active variants: an archive or a merge ends them in its own transaction", async () => {
    await rolledBack(sql, async (tx) => {
      const { id: made } = await followed(tx);
      await tx`UPDATE app.variant SET status = 'archived', version = 2, updated_at = ${LATER} WHERE id = ${made}`;
      expect(await atCommit(tx)).toBe(REFUSED);
      await change(tx, made, { number: 2, change: "archived", at: LATER });
      await tx`DELETE FROM app.daily_pack WHERE variant_id = ${made}`;
      expect(await atCommit(tx)).toBe("none");
      const again = await change(tx, made, { number: 3, at: LATER });
      await pack(tx, made, again, LATER);
      expect(await atCommit(tx)).toBe(REFUSED); // an archived variant isn't followed again
    });
  });
});
