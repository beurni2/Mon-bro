// What a failure of the database says about trying again (./failures.ts), by its code alone.
import { describe, expect, it } from "vitest";
import { databaseFailure } from "./failures.ts";

const driver = (code: string) => Object.assign(new Error(`write ${code} host:5432`), { code });
const postgres = (code?: string) => Object.assign(new Error('Key "secret"'), { name: "PostgresError", code });

describe("a failure of the database", () => {
  it("is unavailable when the database is out of reach, or busy with others: it passes on its own", () => {
    for (const code of ["CONNECTION_CLOSED", "CONNECT_TIMEOUT", "ECONNREFUSED", "QUEUE_TIMEOUT", "QUERY_TIMEOUT"]) {
      expect(databaseFailure(driver(code)), code).toBe("unavailable");
    }
    // 55P03 is a lock not had within its limit.
    for (const code of ["08006", "40001", "40P01", "53300", "55P03", "57P01", "57P03"]) {
      expect(databaseFailure(postgres(code)), code).toBe("unavailable");
    }
  });

  it("is too slow when the server stopped a statement at its limit", () => {
    expect(databaseFailure(postgres("57014"))).toBe("too_slow");
  });

  it("is refused for anything else the database says, a transaction left silent among them", () => {
    for (const code of ["23505", "23514", "25P03", "55000", "57P05", undefined]) {
      expect(databaseFailure(postgres(code)), code).toBe("refused");
    }
  });

  it("isn't one when something else failed", () => {
    for (const error of [new Error("x"), driver("ERR_INVALID_ARG_TYPE"), "a string", undefined, { code: "55P03" }]) {
      expect(databaseFailure(error)).toBeUndefined();
    }
  });
});
