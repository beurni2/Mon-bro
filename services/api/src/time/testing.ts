// The tests' fake clock (docs/TECH-DESIGN.md section 9: integration tests run with the time
// module's fake clock). It answers the instant a test sets, and, like the server's clocks, refuses
// to sample outside READ COMMITTED, so a command tested with it can't pass in ci and fail on dev
// (./clock.ts). Not exported from the package's main entry: only `@monbro/api/testing`.

import { requireReadCommitted, serverNow, type Clock, type ClockSql, type ServerNow } from "./clock.ts";

export interface FakeClock extends Clock {
  /** Sets the time the next samples answer. */
  set(instant: string | Date): void;
  /** Moves the time on by `ms` milliseconds. */
  advance(ms: number): void;
  /** The time it answers now, without a transaction. */
  peek(): ServerNow;
}

function micros(instant: string | Date): bigint {
  const ms = typeof instant === "string" ? Date.parse(instant) : instant.getTime();
  if (!Number.isFinite(ms)) throw new Error(`time: ${String(instant)} isn't an instant`);
  return BigInt(ms) * 1000n;
}

export function fakeClock(start: string | Date): FakeClock {
  let now = micros(start);
  return {
    async sample(tx: ClockSql) {
      const rows = await tx`SELECT pg_catalog.current_setting('transaction_isolation') AS isolation`;
      requireReadCommitted(rows[0]?.["isolation"]);
      return serverNow(now);
    },
    set(instant) {
      now = micros(instant);
    },
    advance(ms) {
      now += BigInt(ms) * 1000n;
    },
    peek() {
      return serverNow(now);
    },
  };
}
