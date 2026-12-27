// The worker's arithmetic and the names of its failures (docs/plans/stage-1-uploads.md section 1):
// the backoff after a failure, the waits between looks for a file, and a failure's kind, which is all
// a log line or `app.job.last_error` keeps of it (T13, T57). The loop itself runs against Postgres in
// tests/src/uploads/worker.test.ts.
import { describe, expect, it } from "vitest";
import { EmbeddingFailure } from "./ai/embedding.ts";
import { backoffMs, FIRST_BACKOFF_MS, MAX_BACKOFF_MS } from "./jobs.ts";
import { StorageFault } from "./storage/supabase.ts";
import { FIRST_LOOK_MS, LAST_LOOK_MS, nextLookMs, UploadCheckFault } from "./upload-check.ts";
import { failureKind, isTransient } from "./worker-loop.ts";

describe("the worker's waits", () => {
  it("backs off from 5 seconds, doubling to at most 10 minutes, less a jitter of up to a fifth", () => {
    expect([1, 2, 3, 8, 9, 30].map((attempt) => backoffMs(attempt, () => 0))).toEqual([
      5_000, 10_000, 20_000, 600_000, 600_000, 600_000,
    ]);
    expect(backoffMs(1, () => 0.999_999)).toBe(Math.round(FIRST_BACKOFF_MS * 0.8));
    for (let attempt = 1; attempt <= 12; attempt += 1) {
      const wait = backoffMs(attempt);
      expect(wait).toBeGreaterThanOrEqual(FIRST_BACKOFF_MS * 0.8);
      expect(wait).toBeLessThanOrEqual(MAX_BACKOFF_MS);
    }
  });

  it("looks for a file after 2 seconds, then a thirtieth of its URL's age, at most a minute", () => {
    expect([0, 30_000, 60_000, 300_000, 1_800_000, 7_200_000].map(nextLookMs)).toEqual([
      FIRST_LOOK_MS,
      FIRST_LOOK_MS,
      FIRST_LOOK_MS,
      10_000,
      LAST_LOOK_MS,
      LAST_LOOK_MS,
    ]);
  });
});

describe("a failure's kind (T13, T57)", () => {
  it("names Storage's operation and fault, the job's own fault, or the database, and nothing of the message", () => {
    expect(failureKind(new StorageFault("read", "unavailable", 503))).toBe("storage_read_unavailable");
    expect(failureKind(new StorageFault("sign_upload", "refused", 400))).toBe("storage_sign_upload_refused");
    expect(failureKind(new UploadCheckFault("pending_missing"))).toBe("pending_missing");
    const postgres = Object.assign(new Error('duplicate key value "secret"'), { name: "PostgresError", code: "23505" });
    expect(failureKind(postgres)).toBe("database");
    expect(failureKind(Object.assign(new Error("write CONNECTION_CLOSED host"), { code: "CONNECTION_CLOSED" }))).toBe(
      "database_unavailable",
    );
    for (const code of ["08006", "40001", "40P01", "53300", "55P03", "57P01", "57P03"]) {
      expect(failureKind(Object.assign(new Error("x"), { name: "PostgresError", code })), code).toBe(
        "database_unavailable",
      );
    }
    expect(failureKind(Object.assign(new Error("x"), { name: "PostgresError", code: "23514" }))).toBe("database");
    expect(failureKind(Object.assign(new Error("x"), { name: "PostgresError", code: "57014" }))).toBe(
      "database_too_slow",
    );
    expect(failureKind(new StorageFault("sign_upload", "exists", 409))).toBe("storage_sign_upload_exists");
    expect(failureKind(new EmbeddingFailure("provider_unavailable"))).toBe("embedding_provider_unavailable");
    expect(failureKind(new TypeError("https://storage.invalid/x?token=y"))).toBe("unexpected");
    expect(failureKind("a string")).toBe("unexpected");
    for (const kind of [
      "storage_sign_upload_unavailable",
      "storage_sign_upload_exists",
      "storage_remove_refused",
      "pending_missing",
      "database",
      "database_unavailable",
      "database_too_slow",
      "unexpected",
    ]) {
      expect(kind).toMatch(/^[a-z_]{1,40}$/u);
    }
  });

  it("calls only Storage or the database out of reach, or busy, a passing failure, which never makes a job dead", () => {
    for (const kind of ["storage_read_unavailable", "storage_remove_unavailable", "database_unavailable"]) {
      expect(isTransient(kind), kind).toBe(true);
    }
    for (const kind of [
      "storage_put_refused",
      "storage_read_exists",
      "pending_missing",
      "database",
      // A statement that never ends would keep the job coming back for ever.
      "database_too_slow",
      "unexpected",
    ]) {
      expect(isTransient(kind), kind).toBe(false);
    }
  });
});
