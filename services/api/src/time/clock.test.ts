// The time module's pure parts: the instant's text, the sample's checks, and the choice of clock
// on a stubbed catalog (T1, T5). Its behaviour against Postgres is tests/src/db/clock.test.ts.
import { describe, expect, it } from "vitest";
import { prepareClock, requireReadCommitted, sampled, serverNow, toDate, toInstant, type ClockSql } from "./clock.ts";
import { fakeClock } from "./testing.ts";

/** A stub of the catalog queries prepareClock makes, answering each from `answers` in turn. */
function stub(answers: Record<string, unknown>[][]): ClockSql & { texts: string[] } {
  const texts: string[] = [];
  const fn = ((template: TemplateStringsArray) => {
    texts.push(template.join("?"));
    const next = answers.shift();
    if (next === undefined) return Promise.reject(new Error("no more answers"));
    return Promise.resolve(next);
  }) as unknown as ClockSql & { texts: string[] };
  fn.texts = texts;
  return fn;
}

describe("the time module", () => {
  it("writes the server's time to the millisecond, dropping the microseconds, never rounding up (T1)", () => {
    expect(toInstant(serverNow(1_796_200_800_999_999n))).toBe("2026-12-02T08:40:00.999Z");
    expect(toInstant(serverNow(1_796_200_800_000_000n))).toBe("2026-12-02T08:40:00.000Z");
    expect(toInstant(serverNow(-1n))).toBe("1969-12-31T23:59:59.999Z");
    expect(toDate(serverNow(1_796_200_800_123_999n)).toISOString()).toBe("2026-12-02T08:40:00.123Z");
  });

  it("takes a sample only as whole microseconds, under READ COMMITTED", () => {
    expect(sampled([{ now_us: "1796200800000000", isolation: "read committed" }]).epochMicroseconds).toBe(
      1_796_200_800_000_000n,
    );
    expect(() => sampled([{ now_us: "1796200800000000", isolation: "repeatable read" }])).toThrow(/READ COMMITTED/u);
    expect(() => sampled([{ now_us: "1796200800000000.5", isolation: "read committed" }])).toThrow(/microseconds/u);
    expect(() => sampled([{ now_us: 1796200800000000, isolation: "read committed" }])).toThrow(/microseconds/u);
    expect(() => sampled([])).toThrow(/READ COMMITTED/u);
    expect(() => {
      requireReadCommitted("serializable");
    }).toThrow(/READ COMMITTED/u);
  });

  it("refuses any environment but dev and prod, before asking the database anything (T5)", async () => {
    for (const environment of ["", "Dev", "production", "staging", "dev "]) {
      const sql = stub([]);
      await expect(prepareClock(environment, sql)).rejects.toThrow(/not dev or prod/u);
      expect(sql.texts).toEqual([]);
    }
  });

  it("refuses to run prod on a database that has a dev clock (T5)", async () => {
    await expect(prepareClock("prod", stub([[{ present: true }]]))).rejects.toThrow(/prod refuses a dev clock/u);
    const prod = await prepareClock("prod", stub([[{ present: false }]]));
    const sample = stub([[{ now_us: "1796200800000000", isolation: "read committed" }]]);
    expect((await prod.sample(sample)).epochMicroseconds).toBe(1_796_200_800_000_000n);
    // prod's query has no offset at all: it never names the dev clock.
    expect(sample.texts.join("")).not.toMatch(/dev_clock/u);
    // Its real time is the same query (ADR-039).
    const wall = stub([[{ now_us: "1796200800000002", isolation: "read committed" }]]);
    expect((await prod.wall(wall)).wallMicroseconds).toBe(1_796_200_800_000_002n);
    expect(wall.texts).toEqual(sample.texts);
  });

  it("refuses to run dev without a dev clock as db/dev/dev_clock.sql makes it", async () => {
    await expect(prepareClock("dev", stub([[{ present: false }]]))).rejects.toThrow(/dev's clock reads app.dev_clock/u);
    await expect(prepareClock("dev", stub([[{ present: true }], [{ sound: false }]]))).rejects.toThrow(/as db\/dev/u);
    await expect(prepareClock("dev", stub([[{ present: true }], [{ sound: true }]]))).rejects.toThrow(/can't read/u);
    await expect(prepareClock("dev", stub([[{ present: true }], [{ sound: true }], []]))).rejects.toThrow(/one row/u);
    const dev = await prepareClock(
      "dev",
      stub([[{ present: true }], [{ sound: true }], [{ offset_microseconds: "0" }]]),
    );
    const sample = stub([[{ now_us: "1796200800000001", isolation: "read committed" }]]);
    expect((await dev.sample(sample)).epochMicroseconds).toBe(1_796_200_800_000_001n);
    expect(sample.texts.join("")).toMatch(/app\.dev_clock/u);
    // Without its row the sample has no time: it fails rather than drop the offset.
    expect(sample.texts.join("")).not.toMatch(/coalesce/iu);
    await expect(dev.sample(stub([[{ now_us: null, isolation: "read committed" }]]))).rejects.toThrow(/microseconds/u);
    // Real time, for the authenticator's codes only, leaves the offset out (ADR-039), under the same checks.
    const wall = stub([[{ now_us: "1796200800000003", isolation: "read committed" }]]);
    expect((await dev.wall(wall)).wallMicroseconds).toBe(1_796_200_800_000_003n);
    expect(wall.texts.join("")).not.toMatch(/dev_clock|offset/u);
    expect(wall.texts.join("")).toMatch(/pg_catalog\.clock_timestamp\(\)/u);
    await expect(dev.wall(stub([[{ now_us: "1796200800000003", isolation: "serializable" }]]))).rejects.toThrow(
      /READ COMMITTED/u,
    );
    await expect(dev.wall(stub([[{ now_us: null, isolation: "read committed" }]]))).rejects.toThrow(/microseconds/u);
  });

  it("gives the tests a fake clock that refuses another isolation too", async () => {
    const clock = fakeClock("2026-12-02T08:40:00Z");
    const ok = stub([[{ isolation: "read committed" }]]);
    expect(toInstant(await clock.sample(ok))).toBe("2026-12-02T08:40:00.000Z");
    clock.advance(1500);
    expect(toInstant(clock.peek())).toBe("2026-12-02T08:40:01.500Z");
    await expect(clock.sample(stub([[{ isolation: "serializable" }]]))).rejects.toThrow(/READ COMMITTED/u);
    await expect(clock.wall(stub([[{ isolation: "serializable" }]]))).rejects.toThrow(/READ COMMITTED/u);
  });

  it("moves the fake clock's samples by an offset as dev's does, leaving real time (ADR-039)", async () => {
    const clock = fakeClock("2026-12-02T08:40:00Z");
    clock.shift(696_000);
    expect(toInstant(clock.peek())).toBe("2026-12-02T08:51:36.000Z");
    expect(clock.peekWall().wallMicroseconds).toBe(1_796_200_800_000_000n);
    expect((await clock.wall(stub([[{ isolation: "read committed" }]]))).wallMicroseconds).toBe(1_796_200_800_000_000n);
    clock.advance(1000);
    expect(clock.peekWall().wallMicroseconds).toBe(1_796_200_801_000_000n);
    expect(toInstant(clock.peek())).toBe("2026-12-02T08:51:37.000Z");
    clock.set("2026-12-03T00:00:00Z");
    expect(clock.peek().epochMicroseconds - clock.peekWall().wallMicroseconds).toBe(696_000_000n);
    expect(() => {
      clock.shift(-1);
    }).toThrow(/only moves forward/u);
  });
});
