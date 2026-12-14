// The per-account limit on the counted reads (countCatalogRegistrations; docs/plans/stage-2-read-limits.md
// sections 3 and 4; slice 2c's part 2 privacy review, finding 1; T1, T7, T73): 60 reads in a window of 10
// minutes, counted per account on the server's clock; past it RATE_LIMITED with the seconds left and
// nothing written; a window that has passed starts again; one account's limit leaves another's alone; a
// guest and a Studio session refused before any count; and two reads at once judged one after the other,
// through the account's row, on real connections.
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, operator, Places } from "../geography/places.ts";
import { randomId } from "../random.ts";

const kit = makeKit();
const places = new Places(kit);
let awa: { access: string; id: string };
let ben: { access: string; id: string };
let admin: { access: string; id: string };
let closedZone: string;

beforeAll(async () => {
  const city = await places.locality(true);
  await places.zone(city.id, true);
  closedZone = (await places.zone(city.id, false)).id;
  awa = await buyer(kit);
  ben = await buyer(kit);
  admin = await operator(kit, "admin");
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const LIMIT = 60;
const WINDOW_MS = 10 * 60_000;

function counts(
  token: string | undefined,
  body: Json = { entry_ids: [randomId("var")] },
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", "/v1/catalog/counts", token, { payload: body });
}

/** The server clock's instant now, as Postgres reads it. */
function now(): string {
  return new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
}

/** The account's row for the counts: its count, and when its window started (milliseconds since 1970). */
async function row(userId: string): Promise<{ reads: number; started: number } | undefined> {
  const [found] = await kit.sql<{ reads: number; started: string }[]>`
    SELECT reads, (EXTRACT(EPOCH FROM window_started_at) * 1000)::int8::text AS started FROM app.read_limit
    WHERE user_id = ${userId} AND scope = 'catalog_counts'`;
  return found === undefined ? undefined : { reads: found.reads, started: Number(found.started) };
}

/** Sets the account's window to have started at `started` with `reads` counted. */
async function plant(userId: string, reads: number, started = now()): Promise<void> {
  await kit.sql`
    INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
    VALUES (${userId}, 'catalog_counts', ${started}, ${reads})
    ON CONFLICT (user_id, scope) DO UPDATE SET window_started_at = EXCLUDED.window_started_at, reads = EXCLUDED.reads`;
}

/** Runs `request` while another transaction holds `lock`, then writes `during` there and commits (as suggestions.test.ts's). */
async function whileHolding(
  lock: (tx: TransactionSql) => Promise<unknown>,
  request: () => Promise<LightMyRequestResponse>,
  during: (tx: TransactionSql) => Promise<void>,
): Promise<LightMyRequestResponse> {
  const started: Promise<LightMyRequestResponse>[] = [];
  await kit.sql.begin(async (tx) => {
    const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
    await lock(tx);
    started.push(request());
    for (let look = 0; ; look += 1) {
      const [found] = await kit.sql<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
        WHERE ${me?.pid ?? 0}::int = ANY(pg_catalog.pg_blocking_pids(pid))`;
      if ((found?.waiting ?? 0) > 0) break;
      if (look === 250) throw new Error("read-limits: the request never waited on the lock");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await during(tx);
  });
  const [answer] = started;
  if (answer === undefined) throw new Error("read-limits: the request didn't start");
  return answer;
}

describe("the counted reads' limit, per account (countCatalogRegistrations)", () => {
  it("counts each read in the window the first one starts, on the server's clock", async () => {
    await kit.sql`DELETE FROM app.read_limit WHERE user_id = ${awa.id}`;
    const started = Date.parse(now());
    for (let read = 0; read < 3; read += 1) {
      expect((await counts(awa.access)).statusCode).toBe(200);
      kit.clock.advance(1_000);
    }
    expect(await row(awa.id)).toEqual({ reads: 3, started });
  });

  it("answers the 60th read, then refuses the 61st with the seconds left, writing nothing", async () => {
    await plant(awa.id, LIMIT - 1);
    expect((await counts(awa.access)).statusCode).toBe(200);
    expect((await row(awa.id))?.reads).toBe(LIMIT);
    const refused = await counts(awa.access);
    expect(refused.statusCode).toBe(429);
    expect(refused.json<Json>()).toMatchObject({ code: "RATE_LIMITED", retry_after_seconds: WINDOW_MS / 1000 });
    expect(refused.body).not.toContain("entry");
    expect((await row(awa.id))?.reads).toBe(LIMIT);
  });

  it("says at least a second when less than one is left, and starts a new window once it has passed", async () => {
    await plant(awa.id, LIMIT);
    kit.clock.advance(WINDOW_MS - 500);
    expect((await counts(awa.access)).json<Json>()).toMatchObject({ code: "RATE_LIMITED", retry_after_seconds: 1 });
    kit.clock.advance(500);
    const fresh = await counts(awa.access);
    expect(fresh.statusCode).toBe(200);
    expect((await row(awa.id))?.reads).toBe(1);
  });

  it("leaves another account's reads alone", async () => {
    await plant(awa.id, LIMIT);
    await kit.sql`DELETE FROM app.read_limit WHERE user_id = ${ben.id}`;
    expect((await counts(awa.access)).statusCode).toBe(429);
    expect((await counts(ben.access)).statusCode).toBe(200);
    expect((await row(ben.id))?.reads).toBe(1);
  });

  it("counts a read whose added zone isn't open, and refuses it the same way past the limit", async () => {
    await plant(ben.id, LIMIT - 1);
    const closed = await counts(ben.access, { entry_ids: [randomId("var")], extra_zone_ids: [closedZone] });
    expect(closed.json<Json>()).toMatchObject({ code: "ZONE_NOT_ACTIVE" });
    expect((await row(ben.id))?.reads).toBe(LIMIT);
    const past = await counts(ben.access, { entry_ids: [randomId("var")], extra_zone_ids: [closedZone] });
    expect(past.json<Json>()).toMatchObject({ code: "RATE_LIMITED" });
  });

  it("refuses a guest and a Studio session before any count, making no row", async () => {
    expect((await counts(undefined)).json<Json>()).toMatchObject({ code: "UNAUTHENTICATED" });
    expect((await counts(admin.access)).json<Json>()).toMatchObject({ code: "UNAUTHENTICATED" });
    expect(await row(admin.id)).toBeUndefined();
  });

  it("judges two reads at once one after the other, through the account's row (T1: the clock after the lock)", async () => {
    await plant(ben.id, LIMIT - 1);
    const answer = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.read_limit WHERE user_id = ${ben.id} AND scope = 'catalog_counts' FOR UPDATE`,
      () => counts(ben.access),
      async (tx) => {
        await tx`UPDATE app.read_limit SET reads = reads + 1 WHERE user_id = ${ben.id} AND scope = 'catalog_counts'`;
      },
    );
    expect(answer.json<Json>()).toMatchObject({ code: "RATE_LIMITED" });
    expect((await row(ben.id))?.reads).toBe(LIMIT);
  });
});
