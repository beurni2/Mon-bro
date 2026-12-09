// The command path's tables, the geography's history and the categories hold the shapes
// db/migrations/0005_geography_commands.sql gives them, whatever the API sends (spec §19, §26; T54,
// T55, T59). Each test writes its own rows, with random ids, in a transaction that is rolled back.
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const CHECK = "23514";
const FOREIGN_KEY = "23503";
const UNIQUE = "23505";
const REFUSED = "23000";
const REQUEST = `req_${"a".repeat(22)}`;

function id(prefix: string): string {
  return randomId(prefix);
}

async function user(tx: TransactionSql): Promise<string> {
  const usr = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${usr}, 1, ${AT}, ${AT})`;
  return usr;
}

function change(tx: TransactionSql, version: number, overrides: { reason?: string; preview?: string } = {}) {
  return tx`
    INSERT INTO app.geography_change (id, preview_id, action, target_id, reason, operator_id, impact_branches,
                                      impact_buyers, impact_open_requests, geography_version, effective_at)
    VALUES (${id("gch")}, ${overrides.preview ?? id("gpv")}, 'archive_zone', ${id("zon")},
            ${overrides.reason ?? "Motif"}, ${id("usr")}, 0, 0, 0, ${version}, ${AT})`;
}

function auditEvent(tx: TransactionSql, overrides: { reason?: string; request?: string } = {}) {
  return tx`
    INSERT INTO app.audit_event (id, actor_id, action, target_type, target_id, reason, request_id, occurred_at)
    VALUES (${id("aud")}, ${id("usr")}, 'geography.archive_zone', 'zone', ${id("zon")},
            ${overrides.reason ?? "Motif"}, ${overrides.request ?? REQUEST}, ${AT})`;
}

describe("Studio's history and audit trail (spec §19; T59)", () => {
  it("refuse an update, a delete and a truncate: they're append-only", async () => {
    await rolledBack(sql, async (tx) => {
      const version = 1_000_000 + Math.floor(Math.random() * 1_000_000);
      await change(tx, version);
      await auditEvent(tx);
      for (const table of ["geography_change", "audit_event"]) {
        expect(await sqlState(tx, (sp) => sp.unsafe(`UPDATE app.${table} SET reason = 'Autre'`))).toBe(REFUSED);
        expect(await sqlState(tx, (sp) => sp.unsafe(`DELETE FROM app.${table}`))).toBe(REFUSED);
        expect(await sqlState(tx, (sp) => sp.unsafe(`TRUNCATE app.${table}`))).toBe(REFUSED);
      }
    });
  });

  it("hold one change per version and per preview, from version 2, with a reason as the contract takes it", async () => {
    await rolledBack(sql, async (tx) => {
      const version = 2_000_000 + Math.floor(Math.random() * 1_000_000);
      const preview = id("gpv");
      await change(tx, version, { preview });
      expect(await sqlState(tx, (sp) => change(sp, version))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => change(sp, version + 1, { preview }))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => change(sp, 1))).toBe(CHECK);
      for (const reason of ["", " Motif", "Motif\n", "x".repeat(501)]) {
        expect(await sqlState(tx, (sp) => change(sp, version + 2, { reason })), JSON.stringify(reason)).toBe(CHECK);
        expect(await sqlState(tx, (sp) => auditEvent(sp, { reason })), JSON.stringify(reason)).toBe(CHECK);
      }
      expect(await sqlState(tx, (sp) => change(sp, version + 3, { reason: "Ligne\nsuivante" }))).toBe("none");
      expect(await sqlState(tx, (sp) => auditEvent(sp, { request: "req_court" }))).toBe(CHECK);
    });
  });
});

describe("the command path's receipts and outbox (T54, T55)", () => {
  it("store a receipt's status, answer and time together, under its caller", async () => {
    await rolledBack(sql, async (tx) => {
      const caller = await user(tx);
      const insert = (sp: TransactionSql, status: number | null, answer: string | null, at: string | null) =>
        sp`INSERT INTO app.idempotency_record (caller_id, operation_id, idempotency_key, request_sha256, status, answer, stored_at)
           VALUES (${caller}, 'applyGeographyChange', ${randomUUID()}, ${Buffer.alloc(32)}, ${status}, ${answer}, ${at})`;
      expect(await sqlState(tx, (sp) => insert(sp, null, null, null))).toBe("none");
      expect(await sqlState(tx, (sp) => insert(sp, 201, "{}", AT))).toBe("none");
      expect(await sqlState(tx, (sp) => insert(sp, 201, null, AT))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => insert(sp, null, "{}", null))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => insert(sp, 201, "{}", null))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => insert(sp, 409, "{}", AT))).toBe(CHECK);
      const stranger = (sp: TransactionSql) =>
        sp`INSERT INTO app.idempotency_record (caller_id, operation_id, idempotency_key, request_sha256)
           VALUES (${id("usr")}, 'applyGeographyChange', ${randomUUID()}, ${Buffer.alloc(32)})`;
      expect(await sqlState(tx, stranger)).toBe(FOREIGN_KEY);
      const short = (sp: TransactionSql) =>
        sp`INSERT INTO app.idempotency_record (caller_id, operation_id, idempotency_key, request_sha256)
           VALUES (${caller}, 'applyGeographyChange', ${randomUUID()}, ${Buffer.alloc(16)})`;
      expect(await sqlState(tx, short)).toBe(CHECK);
    });
  });

  it("keep an event's payload an object, and its delivery after it", async () => {
    await rolledBack(sql, async (tx) => {
      const event = (sp: TransactionSql, payload: unknown, published: string | null) =>
        sp`INSERT INTO app.outbox_event (event_id, event_type, aggregate_type, aggregate_id, aggregate_version,
                                         occurred_at, correlation_id, schema_version, payload, published_at)
           VALUES (${id("evt")}, 'geography.changed', 'zone', ${id("zon")}, 2, ${AT}, ${REQUEST}, 1,
                   ${sp.json(payload as never)}, ${published})`;
      expect(await sqlState(tx, (sp) => event(sp, { target_id: "zon_x" }, null))).toBe("none");
      expect(await sqlState(tx, (sp) => event(sp, ["zon_x"], null))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => event(sp, {}, "2026-12-01T00:00:00Z"))).toBe(CHECK);
    });
  });
});

describe("categories and interests (spec §2, §26)", () => {
  it("names a category once under its parent, top-level ones too, and never as its own parent", async () => {
    await rolledBack(sql, async (tx) => {
      const name = id("Rayon");
      const insert = (sp: TransactionSql, cat: string, parent: string | null, n = name) =>
        sp`INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
           VALUES (${cat}, ${n}, ${parent}, true, ${AT}, ${AT})`;
      const top = id("cat");
      await insert(tx, top, null);
      expect(await sqlState(tx, (sp) => insert(sp, id("cat"), null))).toBe(UNIQUE);
      const child = id("cat");
      expect(await sqlState(tx, (sp) => insert(sp, child, top))).toBe("none");
      expect(await sqlState(tx, (sp) => insert(sp, id("cat"), top))).toBe(UNIQUE);
      const self = id("cat");
      expect(await sqlState(tx, (sp) => insert(sp, self, self, id("Autre")))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => insert(sp, id("cat"), id("cat"), id("Autre")))).toBe(FOREIGN_KEY);
      expect(await sqlState(tx, (sp) => insert(sp, id("cat"), null, " Rayon"))).toBe(CHECK);
    });
  });

  it("ties an interest to its account and an existing category, once", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = await user(tx);
      const cat = id("cat");
      await tx`INSERT INTO app.category (id, name, active, created_at, updated_at) VALUES (${cat}, ${id("Rayon")}, true, ${AT}, ${AT})`;
      const interest = (sp: TransactionSql, u: string, c: string) =>
        sp`INSERT INTO app.buyer_interest (user_id, category_id, created_at) VALUES (${u}, ${c}, ${AT})`;
      await interest(tx, usr, cat);
      expect(await sqlState(tx, (sp) => interest(sp, usr, cat))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => interest(sp, usr, id("cat")))).toBe(FOREIGN_KEY);
      expect(await sqlState(tx, (sp) => interest(sp, id("usr"), cat))).toBe(FOREIGN_KEY);
    });
  });
});

describe("names", () => {
  it("sort in French by app.fr, whatever the database's own collation: accents with their letter", async () => {
    const names = ["Vêtements", "Énergie solaire", "électronique", "Alimentation", "Zone 2"];
    const french = await sql<{ name: string }[]>`
      SELECT name FROM unnest(${names}::text[]) AS name ORDER BY name COLLATE app.fr
    `;
    expect(french.map((row) => row.name)).toEqual([
      "Alimentation",
      "électronique",
      "Énergie solaire",
      "Vêtements",
      "Zone 2",
    ]);
    const bytes = await sql<{ name: string }[]>`
      SELECT name FROM unnest(${names}::text[]) AS name ORDER BY name COLLATE "C"
    `;
    expect(bytes.map((row) => row.name)).not.toEqual(french.map((row) => row.name));
  });
});
