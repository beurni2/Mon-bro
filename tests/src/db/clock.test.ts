// The server's clock against Postgres (T1, T3, T5; ADR-011; services/api/src/time/clock.ts;
// db/dev/dev_clock.sql). The test database is like `prod`'s: it has no dev clock. The dev clock is
// made inside transactions that are rolled back, as `monbro_app`, as `ops` makes it on `dev`.
import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { prepareClock, type Clock } from "@monbro/api";
import { fakeClock } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, DEV_CLOCK_SQL, rolledBack, sqlState } from "../database.ts";

const sql = appSql(3);
afterAll(() => sql.end({ timeout: 5 }));

const INTEGRITY = "23000";
const HOUR_US = 3_600_000_000n;

async function transactionStart(tx: TransactionSql): Promise<bigint> {
  const [row] = await tx<{ us: string }[]>`
    SELECT (extract(epoch FROM pg_catalog.now()) * 1000000)::int8::text AS us`;
  return BigInt(row?.us ?? "");
}

async function makeDevClock(tx: TransactionSql): Promise<void> {
  await tx.unsafe(readFileSync(DEV_CLOCK_SQL, "utf8"));
}

describe("prod's clock", () => {
  it("is chosen on a database with no dev clock, and dev refuses that database", async () => {
    await expect(prepareClock("prod", sql)).resolves.toBeDefined();
    await expect(prepareClock("dev", sql)).rejects.toThrow(/dev's clock reads app\.dev_clock/u);
  });

  it("refuses an environment that isn't dev or prod", async () => {
    for (const environment of ["", "staging", "Dev", "prod "]) {
      await expect(prepareClock(environment, sql), JSON.stringify(environment)).rejects.toThrow(/not dev or prod/u);
    }
  });

  it("reads the time after a lock wait, not the transaction's start (T1)", async () => {
    const clock = await prepareClock("prod", sql);
    const key = BigInt(randomInt(1, 2 ** 47)).toString();
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => (taken = resolve));
    const holder = sql.begin(async (tx) => {
      await tx`SELECT pg_catalog.pg_advisory_xact_lock(${key}::int8)`;
      taken();
      await tx`SELECT pg_catalog.pg_sleep(0.3)`;
    });
    await lockTaken;
    const { start, sample } = await sql.begin(async (tx) => {
      const begun = await transactionStart(tx);
      await tx`SELECT pg_catalog.pg_advisory_xact_lock(${key}::int8)`;
      return { start: begun, sample: await clock.sample(tx) };
    });
    await holder;
    expect(sample.epochMicroseconds - start).toBeGreaterThanOrEqual(250_000n);
  });

  it("refuses to sample outside READ COMMITTED, as the fake clock does", async () => {
    const clock = await prepareClock("prod", sql);
    for (const level of ["repeatable read", "serializable"]) {
      await expect(
        sql.begin(`isolation level ${level}`, (tx) => clock.sample(tx)),
        level,
      ).rejects.toThrow(/READ COMMITTED/u);
      await expect(
        sql.begin(`isolation level ${level}`, (tx) => fakeClock("2026-12-02T08:40:00Z").sample(tx)),
        `fake, ${level}`,
      ).rejects.toThrow(/READ COMMITTED/u);
      await expect(
        sql.begin(`isolation level ${level}`, (tx) => clock.wall(tx)),
        `wall, ${level}`,
      ).rejects.toThrow(/READ COMMITTED/u);
    }
  });
});

describe("dev's clock", () => {
  it("is chosen once db/dev/dev_clock.sql has run, and prod then refuses the database (T5)", async () => {
    await rolledBack(sql, async (tx) => {
      await makeDevClock(tx);
      await expect(prepareClock("dev", tx)).resolves.toBeDefined();
      await expect(prepareClock("prod", tx)).rejects.toThrow(/prod refuses a dev clock/u);
    });
  });

  it("adds the offset to Postgres's own clock, which moves forward only (T3)", async () => {
    await rolledBack(sql, async (tx) => {
      await makeDevClock(tx);
      const dev: Clock = await prepareClock("dev", tx);
      const prod: Clock = await prepareClock("prod", sql);
      const without = await dev.sample(tx);
      const before = await prod.sample(tx);
      expect(without.epochMicroseconds - before.epochMicroseconds).toBeLessThanOrEqual(0n);

      await tx`UPDATE app.dev_clock SET offset_microseconds = ${HOUR_US.toString()}::int8`;
      const ahead = await dev.sample(tx);
      const after = await prod.sample(tx);
      expect(ahead.epochMicroseconds - after.epochMicroseconds).toBeGreaterThanOrEqual(HOUR_US - 1_000_000n);
      expect(ahead.epochMicroseconds - after.epochMicroseconds).toBeLessThanOrEqual(HOUR_US);

      const back = (sp: TransactionSql) =>
        sp`UPDATE app.dev_clock SET offset_microseconds = ${(HOUR_US - 1n).toString()}::int8`;
      expect(await sqlState(tx, back), "moved back").toBe(INTEGRITY);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.dev_clock`), "deleted").toBe(INTEGRITY);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.dev_clock`), "truncated").toBe(INTEGRITY);
      expect(
        await sqlState(tx, (sp) => sp`INSERT INTO app.dev_clock (offset_microseconds) VALUES (0)`),
        "a second row",
      ).toBe("23505");
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.dev_clock SET offset_microseconds = ${(2n * HOUR_US).toString()}::int8`,
        ),
        "moved forward",
      ).toBe("none");
      const later = await dev.sample(tx);
      expect(later.epochMicroseconds - ahead.epochMicroseconds).toBeGreaterThanOrEqual(HOUR_US);
    });
  });

  it("leaves the offset out of real time, which only the authenticator's codes read (ADR-039)", async () => {
    await rolledBack(sql, async (tx) => {
      await makeDevClock(tx);
      const dev = await prepareClock("dev", tx);
      const prod = await prepareClock("prod", sql);
      await tx`UPDATE app.dev_clock SET offset_microseconds = ${HOUR_US.toString()}::int8`;
      const before = await prod.sample(tx);
      const wall = await dev.wall(tx);
      const after = await prod.sample(tx);
      const moved = await dev.sample(tx);
      expect(wall.epochMicroseconds).toBeGreaterThanOrEqual(before.epochMicroseconds);
      expect(wall.epochMicroseconds).toBeLessThanOrEqual(after.epochMicroseconds);
      expect(moved.epochMicroseconds - wall.epochMicroseconds).toBeGreaterThanOrEqual(HOUR_US);
    });
  });

  it("starts at offset 0 with its one row, and samples nothing without it", async () => {
    await rolledBack(sql, async (tx) => {
      await makeDevClock(tx);
      expect(await tx`SELECT offset_microseconds::text AS us FROM app.dev_clock`).toEqual([{ us: "0" }]);
      const dev = await prepareClock("dev", tx);
      // A row lost by hand (its trigger disabled) stops the clock rather than take it back by its offset.
      await tx`ALTER TABLE app.dev_clock DISABLE TRIGGER dev_clock_kept`;
      await tx`DELETE FROM app.dev_clock`;
      await tx`ALTER TABLE app.dev_clock ENABLE TRIGGER dev_clock_kept`;
      expect(await sqlState(tx, (sp) => dev.sample(sp))).toMatch(
        /not a database error: Error: time: the clock answered null/u,
      );
      await expect(prepareClock("dev", tx)).rejects.toThrow(/one row/u);
    });
  });

  it("refuses a dev clock whose triggers aren't all enabled", async () => {
    await rolledBack(sql, async (tx) => {
      await makeDevClock(tx);
      await tx`ALTER TABLE app.dev_clock DISABLE TRIGGER dev_clock_forward`;
      await expect(prepareClock("dev", tx)).rejects.toThrow(/its three triggers enabled/u);
    });
  });

  it("refuses a dev clock with row-level security off (T15)", async () => {
    await rolledBack(sql, async (tx) => {
      await makeDevClock(tx);
      await tx`ALTER TABLE app.dev_clock DISABLE ROW LEVEL SECURITY`;
      await expect(prepareClock("dev", tx)).rejects.toThrow(/row-level security on/u);
    });
  });
});
