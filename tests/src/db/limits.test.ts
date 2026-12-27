// No question to the database waits for ever (services/api/src/db/connection.ts; docs/plans/stage-4-database-limits.md):
// the limits a pool's transactions carry, what the server and the driver stop, and the API while others hold what it
// needs. The limits here are short, so a test waits for them; the API's own test uses the API's.
import { randomUUID } from "node:crypto";
import { connect, API_LINK, HEALTH_LINK, SCRIPT_LINK, WORKER_LINK, type DatabaseLink } from "@monbro/api";
import type { Sql, TransactionSql } from "postgres";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { appSql, databaseUrl } from "../database.ts";
import { buyer, Places } from "../geography/places.ts";
import { makeKit } from "../identity/kit.ts";
import { register, registration } from "../pro/shops.ts";

const other = appSql(2);
afterAll(() => other.end({ timeout: 5 }));

const open: Sql[] = [];
/** A pool within `link`'s limits, ended after its test. */
function pool(link: DatabaseLink): Sql {
  const sql = connect(databaseUrl(), link);
  open.push(sql);
  return sql;
}
afterEach(async () => {
  await Promise.all(open.splice(0).map((sql) => sql.end({ timeout: 1 })));
});

const SHORT: DatabaseLink = { connections: 1, statement: 300, lock: 150, silence: 300, queue: 200 };

/** The limits as the server holds them now, in `tx`. */
async function limitsIn(tx: Sql | TransactionSql): Promise<Record<string, string>> {
  const rows = await tx<{ name: string; setting: string }[]>`
    SELECT name, setting FROM pg_catalog.pg_settings
    WHERE name IN ('statement_timeout', 'lock_timeout', 'idle_in_transaction_session_timeout')`;
  return Object.fromEntries(rows.map((row) => [row.name, row.setting]));
}

/** The code of what `run` fails with, and how long it took. */
async function failing(run: Promise<unknown>): Promise<{ readonly code: unknown; readonly ms: number }> {
  const started = performance.now();
  const code = await run.then(
    () => "none",
    (error: unknown) => (error as { code?: unknown }).code,
  );
  return { code, ms: performance.now() - started };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs `body` while another connection holds an advisory lock nothing else takes. */
const KEY = 4_170_227;
async function whileHeld(body: () => Promise<void>): Promise<void> {
  await other.begin(async (tx) => {
    await tx`SELECT pg_catalog.pg_advisory_xact_lock(${KEY})`;
    await body();
  });
}
const taking = (tx: TransactionSql) => tx`SELECT pg_catalog.pg_advisory_xact_lock(${KEY})`;

describe("a transaction's limits", () => {
  it("are told to the server first, for that transaction alone, whatever its mode", async () => {
    for (const [link, statement, lock, silence] of [
      [API_LINK, "8000", "3000", "10000"],
      [HEALTH_LINK, "2000", "1000", "2000"],
      [WORKER_LINK, "60000", "10000", "60000"],
      [SCRIPT_LINK, "0", "0", "60000"],
    ] as const) {
      const sql = pool({ ...link, connections: 1 });
      const want = { statement_timeout: statement, lock_timeout: lock, idle_in_transaction_session_timeout: silence };
      expect(await sql.begin((tx) => limitsIn(tx))).toEqual(want);
      expect(await sql.begin("isolation level read committed read only", (tx) => limitsIn(tx))).toEqual(want);
      // The one connection, after them: as it came.
      expect(await limitsIn(sql)).toEqual(await limitsIn(other));
    }
  });

  it("leave the transaction's own result, error and isolation as they were", async () => {
    const sql = pool(API_LINK);
    expect(await sql.begin(() => 7)).toBe(7);
    expect(await sql.begin((tx) => [tx`SELECT 1 AS n`, tx`SELECT 2 AS n`])).toMatchObject([[{ n: 1 }], [{ n: 2 }]]);
    await expect(sql.begin(() => Promise.reject(new Error("its own")))).rejects.toThrow("its own");
    const [isolation] = await sql.begin(
      (tx) => tx<{ level: string }[]>`SELECT pg_catalog.current_setting('transaction_isolation') AS level`,
    );
    expect(isolation?.level).toBe("read committed");
  });
});

describe("what waits too long is stopped", () => {
  it("a statement, at its limit, and its connection goes on", async () => {
    const sql = pool(SHORT);
    const stopped = await failing(sql.begin((tx) => tx`SELECT pg_catalog.pg_sleep(5)`));
    expect(stopped.code).toBe("57014");
    expect(stopped.ms).toBeLessThan(2_000);
    expect(await sql`SELECT 1 AS n`).toMatchObject([{ n: 1 }]);
  });

  it("a wait for a lock, before the statement's own limit", async () => {
    const sql = pool(SHORT);
    await whileHeld(async () => {
      const stopped = await failing(sql.begin(taking));
      expect(stopped.code).toBe("55P03");
      expect(stopped.ms).toBeLessThan(2_000);
    });
    await sql.begin(taking);
  });

  it("a transaction left silent, and what it had locked is free again", async () => {
    const sql = pool(SHORT);
    const left = failing(
      sql.begin(async (tx) => {
        await taking(tx);
        await wait(5_000);
      }),
    );
    await wait(100);
    const started = performance.now();
    await other.begin(taking);
    expect(performance.now() - started).toBeLessThan(2_000);
    expect((await left).code).not.toBe("none");
    expect(await sql`SELECT 1 AS n`).toMatchObject([{ n: 1 }]);
  });

  it("a question asked outside a transaction, by the driver", async () => {
    // Two seconds after the server's own limit on a transaction's statement.
    const stopped = await failing(pool(SHORT)`SELECT pg_catalog.pg_sleep(8)`);
    expect(stopped.code).toBe("QUERY_TIMEOUT");
    expect(stopped.ms).toBeGreaterThan(2_000);
    expect(stopped.ms).toBeLessThan(5_000);
  });

  it("a transaction that finds no connection in time, which never runs", async () => {
    const sql = pool({ ...SHORT, statement: 3_000, silence: 3_000 });
    const busy = sql.begin((tx) => tx`SELECT pg_catalog.pg_sleep(1)`);
    let ran = false;
    const stopped = await failing(
      sql.begin(() => {
        ran = true;
      }),
    );
    expect(stopped.code).toBe("QUEUE_TIMEOUT");
    expect(stopped.ms).toBeLessThan(900);
    await busy;
    expect(ran).toBe(false);
  });
});

describe("the API, while another holds what it needs", () => {
  const kit = makeKit({ limited: true });
  const places = new Places(kit);
  afterAll(async () => {
    await places.remove();
    await kit.close();
  });

  const timed = async (url: string) => {
    const started = performance.now();
    const { statusCode, body } = await kit.get(url);
    return { status: statusCode, body, ms: performance.now() - started };
  };

  it("answers each request in its time, its health at once, and what nobody holds as ever", async () => {
    await other.begin(async (tx) => {
      // As a migration that changes the table does; and more requests than the API has connections.
      await tx`LOCK TABLE app.locality IN ACCESS EXCLUSIVE MODE`;
      const asked = Array.from({ length: 2 * API_LINK.connections + 1 }, () => timed("/v1/localities"));
      await wait(500);
      const health = await timed("/v1/health");
      expect(health.status).toBe(200);
      expect(health.ms).toBeLessThan(1_000);
      for (const answer of await Promise.all(asked)) {
        expect(answer).toMatchObject({ status: 503, body: "" });
        expect(answer.ms).toBeLessThan(9_000);
      }
      expect((await timed("/v1/categories")).status).toBe(200);
    });
    expect((await timed("/v1/localities")).status).toBe(200);
  });

  it("does a command it stopped once its key is sent again, and once only (T54)", async () => {
    const city = await places.locality(true);
    const zone = await places.zone(city.id, true);
    const category = await places.category(true);
    const owner = await buyer(kit);
    const key = randomUUID();
    const ask = () => register(kit, owner.access, registration(zone.id, [category.id]), key);
    const stopped = await other.begin(async (tx) => {
      await tx`LOCK TABLE app.merchant IN EXCLUSIVE MODE`;
      return ask();
    });
    expect([stopped.statusCode, stopped.body]).toEqual([503, ""]);
    const made = await ask();
    expect(made.statusCode).toBe(201);
    expect((await ask()).body).toBe(made.body);
    const [owned] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.staff_grant WHERE user_id = ${owner.id}`;
    expect(owned?.n).toBe(1);
  });
});
