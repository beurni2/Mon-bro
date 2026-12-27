// What a failure of the database says about trying again (./failures.ts), by its code alone.
import { describe, expect, it } from "vitest";
import { databaseFailure, undone } from "./failures.ts";

const driver = (code: string) => Object.assign(new Error(`write ${code} host:5432`), { code });
const postgres = (code?: string, severity = "ERROR") =>
  Object.assign(new Error('Key "secret"'), { name: "PostgresError", code, severity });

describe("a failure of the database", () => {
  it("is unavailable when the database is out of reach, or busy with others: it passes on its own", () => {
    for (const code of ["CONNECTION_CLOSED", "CONNECT_TIMEOUT", "ECONNREFUSED", "QUEUE_TIMEOUT", "QUERY_TIMEOUT"]) {
      expect(databaseFailure(driver(code)), code).toBe("unavailable");
    }
    // Its name not found, or no way to it.
    for (const code of ["EAI_AGAIN", "ENOTFOUND", "EHOSTUNREACH"]) {
      expect(databaseFailure(driver(code)), code).toBe("unavailable");
    }
    // 55P03 is a lock not had within its limit.
    for (const code of ["08006", "40001", "40P01", "53300", "55P03", "57P01", "57P03"]) {
      expect(databaseFailure(postgres(code)), code).toBe("unavailable");
    }
  });

  it("is unavailable when it ended the session, or refused one, whatever its code: nothing is wrong with what was asked", () => {
    // A transaction left silent; the pooler full.
    for (const code of ["25P03", "XX000"]) {
      expect(databaseFailure(postgres(code, "FATAL")), code).toBe("unavailable");
    }
  });

  it("is too slow when the server stopped a statement at its limit", () => {
    expect(databaseFailure(postgres("57014"))).toBe("too_slow");
  });

  it("is refused for anything else the database says", () => {
    for (const code of ["23505", "23514", "55000", "XX000", undefined]) {
      expect(databaseFailure(postgres(code)), code).toBe("refused");
    }
  });

  it("isn't one when something else failed", () => {
    for (const error of [new Error("x"), driver("ERR_INVALID_ARG_TYPE"), "a string", undefined, { code: "55P03" }]) {
      expect(databaseFailure(error)).toBeUndefined();
    }
  });
});

describe("what a failure undid for sure", () => {
  it("is what the server stopped, or never had", () => {
    for (const error of [
      ...["40001", "40P01", "55P03", "57014", "57P01"].map((code) => postgres(code)),
      postgres("25P03", "FATAL"),
      ...["QUEUE_TIMEOUT", "CONNECT_TIMEOUT", "ECONNREFUSED"].map(driver),
    ]) {
      expect(undone(error), (error as { code?: string }).code).toBe(true);
    }
  });

  it("isn't what a connection lost on the way may have done, nor what fails again the same way", () => {
    for (const error of [
      ...["CONNECTION_CLOSED", "ECONNRESET", "QUERY_TIMEOUT"].map(driver),
      ...["08006", "08007", "23505"].map((code) => postgres(code)),
      new Error("x"),
      undefined,
    ]) {
      expect(undone(error), (error as { code?: string } | undefined)?.code).toBe(false);
    }
  });
});
