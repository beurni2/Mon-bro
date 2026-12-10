// The tests' fake clock (docs/TECH-DESIGN.md section 9: integration tests run with the time
// module's fake clock). It answers the instant a test sets, and, like the server's clocks, refuses
// to sample outside READ COMMITTED, so a command tested with it can't pass in ci and fail on dev
// (./clock.ts). Not exported from the package's main entry: only `@monbro/api/testing`.

import {
  requireReadCommitted,
  serverNow,
  wallNow,
  type Clock,
  type ClockSql,
  type ServerNow,
  type WallNow,
} from "./clock.ts";

export interface FakeClock extends Clock {
  /** Sets the time the next samples answer; real time moves with it, keeping any offset. */
  set(instant: string | Date): void;
  /** Moves the time on by `ms` milliseconds, real time with it. */
  advance(ms: number): void;
  /**
   * Moves the samples on by `ms` milliseconds as dev's offset does, leaving real time (`wall`)
   * where it is (ADR-039).
   */
  shift(ms: number): void;
  /** The time it answers now, without a transaction. */
  peek(): ServerNow;
  /** Real time now, without the offset and without a transaction: what an authenticator app shows. */
  peekWall(): WallNow;
}

function micros(instant: string | Date): bigint {
  const ms = typeof instant === "string" ? Date.parse(instant) : instant.getTime();
  if (!Number.isFinite(ms)) throw new Error(`time: ${String(instant)} isn't an instant`);
  return BigInt(ms) * 1000n;
}

export function fakeClock(start: string | Date): FakeClock {
  let now = micros(start);
  let offset = 0n;
  async function isolated(tx: ClockSql): Promise<void> {
    const rows = await tx`SELECT pg_catalog.current_setting('transaction_isolation') AS isolation`;
    requireReadCommitted(rows[0]?.["isolation"]);
  }
  return {
    async sample(tx: ClockSql) {
      await isolated(tx);
      return serverNow(now);
    },
    async wall(tx: ClockSql) {
      await isolated(tx);
      return wallNow(now - offset);
    },
    set(instant) {
      now = micros(instant);
    },
    advance(ms) {
      now += BigInt(ms) * 1000n;
    },
    shift(ms) {
      // As dev's offset, only forward (db/dev/dev_clock.sql's triggers).
      if (ms < 0) throw new Error("time: dev's offset only moves forward");
      now += BigInt(ms) * 1000n;
      offset += BigInt(ms) * 1000n;
    },
    peek() {
      return serverNow(now);
    },
    peekWall() {
      return wallNow(now - offset);
    },
  };
}
