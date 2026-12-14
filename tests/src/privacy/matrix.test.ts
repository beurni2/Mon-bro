// The privacy matrix over the API's own routes (docs/TECH-DESIGN.md section 9; T6, T7, T9, T13):
// every registered route has a row, every row's cells are the roles the world can make now, and
// every answer and log line of the run passes the leak scanner.
import { buildApp, connect, HANDLERS, prepareClock, type Clock } from "@monbro/api";
import { fakeStorage, recordingSms, testAuth } from "@monbro/api/testing";
import type { Sql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { runMatrix, type Target } from "./harness.ts";
import { ACTIVE_ROLES, MATRIX, PENDING, ROLES } from "./matrix.ts";
import { documentOperations } from "./operations.ts";
import { plantWorld, type PlantedWorld } from "./world.ts";

const sql = appSql(4);
// The keys and the SMS adapter the app and the world share: the world opens sessions and seals
// secrets with the app's keys, and fixes each sign-in number's code in the adapter's test numbers
// before the app is asked for it, so the scanner knows every code before any answer.
const codes = new Map<string, string>();
const auth = { ...testAuth(), testCodes: codes };
const sms = recordingSms(auth);
const storage = fakeStorage();
let clock: Clock;
let world: PlantedWorld;
const pools: Sql[] = [];

beforeAll(async () => {
  clock = await prepareClock("prod", sql);
  world = await plantWorld(sql, auth, sms, clock, codes, storage);
});
afterAll(async () => {
  await world.remove();
  for (const pool of pools) await pool.end({ timeout: 5 });
  await sql.end({ timeout: 5 });
});

function build(database: "answers" | "unreachable"): Promise<Target> {
  const logs: string[] = [];
  // Unreachable: a real connection refused, on a loopback port nothing listens on.
  const pool = database === "answers" ? sql : connect("postgresql://monbro_app:unused@127.0.0.1:1/postgres");
  if (pool !== sql) pools.push(pool);
  const app = buildApp(
    { sql: pool, clock, auth, sms, environment: "dev", storage },
    { logStream: { write: (line) => void logs.push(line.trimEnd()) } },
  );
  return Promise.resolve({ app, logs });
}

describe("the privacy matrix", () => {
  it("lists section 9's roles, each either in the world now or pending with the slice that makes it", async () => {
    expect(ROLES).toHaveLength(31);
    expect([...ACTIVE_ROLES]).toEqual([
      "guest",
      "buyer.owner",
      "buyer.other",
      "seller.eligible_branch",
      "seller.competing_branch",
      "cashier.branch",
      "cashier.other_branch",
      "staff.manager",
      "staff.owner",
      "staff.finance",
      "staff.revoked",
      "staff.suspended_branch",
      "seller.category_only",
      "seller.registration_pending",
      "seller.registration_paused",
      "seller.unavailable",
      "seller.attribute_unknown",
      "seller.wrong_condition",
      "seller.wrong_zone",
      "seller.version_ineligible",
      "seller.merchant_unapproved",
      "seller.eligibility_lost",
      "seller.stock_unknown",
      "seller.offer_holder_lost_eligibility",
      "studio.support",
      "studio.finance",
      "studio.admin",
    ]);
    for (const [role, slice] of Object.entries(PENDING)) {
      expect(ROLES, role).toContain(role);
      expect(slice, role).toMatch(/^Stage \d/u);
    }
    expect(await world.session("guest")).toBeUndefined();
    for (const role of ACTIVE_ROLES.filter((active) => active !== "guest")) {
      const session = await world.session(role);
      expect(session?.access, role).toMatch(/^mba_/u);
    }
  });

  it("fixes each sign-in number's code before it's asked for, and plants it for no answer and no log line", () => {
    const number = world.number();
    const code = codes.get(number.e164);
    expect(code).toMatch(/^[6-9]{2}[0-9]{4}$/u);
    expect(
      world.sentinels.some((sentinel) => sentinel.forms.includes(code ?? "") && sentinel.visibleTo.length === 0),
    ).toBe(true);
  });

  it("has one row for each operation the API builds, and none for any other", () => {
    expect(MATRIX.map((row) => row.operationId).sort()).toEqual(Object.keys(HANDLERS).sort());
    const ids = new Set(documentOperations().map((op) => op.id));
    for (const row of MATRIX) expect(ids, row.operationId).toContain(row.operationId);
  });

  // The run is every row's states, as every role, each with its guessed and malformed ids and a
  // fresh session per request: thousands of answers, one at a time, growing with each slice. Its
  // time limit is the run's size, not something it checks: ten minutes until slice 2c's
  // registrations brought `ci`'s run near it (549 s before them), fifteen since.
  it("finds nothing wrong in any cell, answer or log line", { timeout: 15 * 60_000 }, async () => {
    const report = await runMatrix({ matrix: MATRIX, world, build });
    expect(report.findings).toEqual([]);
    // Each row, each state, each role at least once.
    const cells = MATRIX.reduce((sum, row) => sum + row.states.length * ACTIVE_ROLES.length, 0);
    expect(report.answers).toBeGreaterThanOrEqual(cells);
  });
});
