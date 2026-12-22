// A branch's report of a request holds the shapes db/migrations/0024_leads.sql gives it, whatever the API
// sends (docs/plans/stage-2-leads.md section 3; spec §19; T13, T46, T59): one of five reasons, an optional
// note of 1 to 500 characters with no space at either end (app.is_reason), the revision the reporter
// read (one the request has), and the reporter's branch and account; kept as received, never changed,
// deleted or truncated; ids, the reason and the note only. Row-level security is on, as on every `app`
// table (closed.test.ts). Each test writes its own rows, with random ids, in a transaction that is rolled
// back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-02T09:40:00Z";
const WEEK = "2026-12-09T08:40:00Z";
const CHECK = "23514";
const FOREIGN = "23503";
const REFUSED = "23000";

const id = (prefix: string) => randomId(prefix);
const reference = () => {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const pick = () => Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  return `${pick()}-${pick()}`;
};

interface World {
  readonly int: string;
  readonly brn: string;
  readonly clerk: string;
}

/** A buyer's active request for a published variant, and a branch whose clerk reads it. */
async function world(tx: TransactionSql): Promise<World> {
  const [usr, clerk, cat, prd, vrt, loc, zon, mer, brn, int] = [
    id("usr"),
    id("usr"),
    id("cat"),
    id("prd"),
    id("var"),
    id("loc"),
    id("zon"),
    id("mer"),
    id("brn"),
    id("int"),
  ];
  for (const user of [usr, clerk])
    await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${user}, 1, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category (id, name, active, created_at, updated_at)
           VALUES (${cat}, ${`Rayon ${cat}`}, true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by,
                                            published_at, published_by)
           VALUES (${cat}, 1, 'draft', '[]'::jsonb, ${AT}, 'usr_admin', NULL, NULL)`;
  await tx`UPDATE app.category_schema SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
           WHERE category_id = ${cat} AND number = 1`;
  await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
           VALUES (${prd}, ${cat}, 'Smart TV', ${`smart tv ${prd.slice(-6).toLowerCase()}`}, ${AT})`;
  await tx`
    INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                             created_at, updated_at)
    VALUES (${vrt}, ${prd}, ${`Smart TV · ${vrt}`}, 1, '[]'::jsonb, ${id("key")}, 'smart tv', 'active', 1, ${AT},
            ${AT})`;
  await tx`SELECT app.adopt_catalog_variant(${vrt}, ${AT}, NULL)`;
  await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
           VALUES (${loc}, ${`Ville ${loc}`}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
           VALUES (${zon}, ${loc}, 'Gounghin', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
           VALUES (${mer}, 'Maison Awa', '+22670123456', 1, ${AT}, ${AT})`;
  await tx`
    INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                            created_at, updated_at)
    VALUES (${brn}, ${mer}, ${id("bq")}, 'Maison Awa', ${zon}, ${loc}, 'Rue 12', '[]'::jsonb, 1, ${AT}, ${AT})`;
  await tx`
    INSERT INTO app.intent (id, user_id, reference, state, revision, routing, max_total_xof, description, version,
                            expires_at, created_at, updated_at)
    VALUES (${int}, ${usr}, ${reference()}, 'active', 1, 1, 175000, 'Un téléviseur pour le salon', 1, ${WEEK},
            ${AT}, ${AT})`;
  await tx`
    INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition, quantity,
                                     warranty, accepts_alternatives, created_at)
    VALUES (${int}, 1, ${vrt}, 1, '[]'::jsonb, 'new', 1, 'preferred', false, ${AT})`;
  return { int, brn, clerk };
}

interface Reported {
  readonly id?: string;
  readonly revision?: number;
  readonly reason?: string;
  readonly note?: string | null;
  readonly branch?: string;
  readonly user?: string;
}

/** Inserts `w.clerk`'s report of `w.int` from `w.brn`, as `made` changes it. */
const reported =
  (w: World, made: Reported = {}) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.intent_report (id, intent_id, branch_id, user_id, revision, reason, note, created_at)
       VALUES (${made.id ?? id("rpt")}, ${w.int}, ${made.branch ?? w.brn}, ${made.user ?? w.clerk},
               ${made.revision ?? 1}, ${made.reason ?? "spam"}, ${made.note === undefined ? null : made.note}, ${AT})`;

describe("app.intent_report", () => {
  it("takes one of five reasons, a trimmed note of 1 to 500 characters or none, for a revision the request has", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      for (const reason of ["prohibited", "contact_details", "abusive", "spam", "other"])
        await reported(w, { reason })(tx);
      await reported(w, { note: "x".repeat(500) })(tx);
      await reported(w, { note: "Un numéro dans la description" })(tx);
      // The same branch and account may report the request again: each report is its own row.
      expect((await tx`SELECT id FROM app.intent_report WHERE intent_id = ${w.int}`).length).toBe(7);
      expect(await sqlState(tx, reported(w, { reason: "fraud" }))).toBe(CHECK);
      expect(await sqlState(tx, reported(w, { note: "" }))).toBe(CHECK);
      expect(await sqlState(tx, reported(w, { note: "x".repeat(501) }))).toBe(CHECK);
      expect(await sqlState(tx, reported(w, { note: " Contact" }))).toBe(CHECK);
      expect(await sqlState(tx, reported(w, { note: "Contact\n" }))).toBe(CHECK);
      expect(await sqlState(tx, reported(w, { revision: 2 }))).toBe(FOREIGN);
      expect(await sqlState(tx, reported(w, { branch: id("brn") }))).toBe(FOREIGN);
      expect(await sqlState(tx, reported(w, { user: id("usr") }))).toBe(FOREIGN);
    });
  });

  it("keeps a report as received: no update, delete or truncate", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const rpt = id("rpt");
      await reported(w, { id: rpt, note: "Contact dans la description" })(tx);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.intent_report SET note = 'Rien' WHERE id = ${rpt}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`UPDATE app.intent_report SET created_at = ${LATER} WHERE id = ${rpt}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.intent_report WHERE id = ${rpt}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.intent_report`)).toBe(REFUSED);
      expect(await tx`SELECT reason, note FROM app.intent_report WHERE id = ${rpt}`).toEqual([
        { reason: "spam", note: "Contact dans la description" },
      ]);
    });
  });

  it("holds ids, the reason and the note only: no budget, phone or name (0035 adds the decision's id)", async () => {
    const columns = await sql<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'app' AND table_name = 'intent_report' ORDER BY column_name`;
    expect(columns.map((column) => column.column_name)).toEqual([
      "branch_id",
      "created_at",
      "decision_id",
      "id",
      "intent_id",
      "note",
      "reason",
      "revision",
      "user_id",
    ]);
  });
});

describe("app.irrelevant_report (0044; FQ102)", () => {
  it("is held once per branch and request, and kept as received", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const rpt = id("rpt");
      const sent = (reportId: string) => (sp: TransactionSql) =>
        sp`INSERT INTO app.irrelevant_report (id, intent_id, branch_id, created_at)
           VALUES (${reportId}, ${w.int}, ${w.brn}, ${AT})`;
      await sent(rpt)(tx);
      expect(await sqlState(tx, sent(id("rpt")))).toBe("23505");
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.irrelevant_report SET created_at = ${LATER} WHERE id = ${rpt}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.irrelevant_report WHERE id = ${rpt}`)).toBe(REFUSED);
      // Moderation's own table still takes its five reasons alone.
      expect(await sqlState(tx, reported(w, { reason: "not_relevant" }))).toBe(CHECK);
    });
  });
});
