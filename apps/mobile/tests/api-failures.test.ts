// The contract's errors, read the same way by every screen (src/api/failures.ts): each code to one
// failure with the facts its body gives, an inaccessible object read as a missing one (T7), and an
// answer that isn't the contract's as `unavailable`.
import { failureOf } from "../src/api/failures.ts";
import type { Answer, ErrorBody } from "../src/api/http.ts";

// The codes and facts here are what a server might send, including what the contract doesn't name,
// so the body is built loose and handed over as the type the reader expects.
const refused = (
  status: number,
  code: string | null,
  extra: Record<string, unknown> = {},
  retryAfter: number | null = null,
): Exclude<Answer, { kind: "ok" }> => ({
  kind: "refused",
  status,
  error: code === null ? null : ({ code, message: "…", request_id: "r1", ...extra } as unknown as ErrorBody),
  retryAfter,
});

test("offline, and anything that isn't the contract's answer (a 401 without its body too), read plainly", () => {
  expect(failureOf({ kind: "offline" })).toEqual({ kind: "offline" });
  expect(failureOf(refused(502, null))).toEqual({ kind: "unavailable" });
  expect(failureOf(refused(200, null))).toEqual({ kind: "unavailable" });
  expect(failureOf(refused(500, "SOMETHING_NEW"))).toEqual({ kind: "unavailable" });
  expect(failureOf(refused(0, null))).toEqual({ kind: "unavailable" });
});

test("a missing object and one that isn't the caller's are the same failure (T7)", () => {
  expect(failureOf(refused(404, "NOT_FOUND"))).toEqual({ kind: "missing", param: null });
  expect(failureOf(refused(404, "NOT_FOUND", { param: "zone_id" }))).toEqual({ kind: "missing", param: "zone_id" });
});

test("each code with the facts its body gives", () => {
  expect(failureOf(refused(401, "UNAUTHENTICATED"))).toEqual({ kind: "signedOut" });
  expect(failureOf(refused(401, null))).toEqual({ kind: "unavailable" });
  expect(failureOf(refused(403, "FORBIDDEN"))).toEqual({ kind: "forbidden" });
  expect(failureOf(refused(409, "VERSION_CONFLICT", { current_version: 4 }))).toEqual({
    kind: "versionConflict",
    currentVersion: 4,
  });
  expect(failureOf(refused(409, "IDEMPOTENCY_MISMATCH"))).toEqual({ kind: "idempotencyMismatch" });
  expect(failureOf(refused(409, "STATE_CONFLICT"))).toEqual({ kind: "stateConflict" });
  expect(failureOf(refused(409, "STOCK_CONFLICT", { available: 3 }))).toEqual({ kind: "stockConflict", available: 3 });
  expect(failureOf(refused(422, "INVALID_REQUEST", { param: "display_name" }))).toEqual({
    kind: "invalid",
    param: "display_name",
  });
  expect(failureOf(refused(422, "ZONE_NOT_ACTIVE", { param: "zone_ids" }))).toEqual({
    kind: "rule",
    code: "ZONE_NOT_ACTIVE",
    param: "zone_ids",
    missing: [],
    attemptsLeft: null,
  });
  expect(failureOf(refused(422, "VERIFICATION_INCOMPLETE", { missing: ["branch_photo", "branch_hours"] }))).toEqual({
    kind: "rule",
    code: "VERIFICATION_INCOMPLETE",
    param: null,
    missing: ["branch_photo", "branch_hours"],
    attemptsLeft: null,
  });
  expect(failureOf(refused(409, "MEDIA_NOT_READY", { param: "photo_upload_ids" }))).toEqual({
    kind: "rule",
    code: "MEDIA_NOT_READY",
    param: "photo_upload_ids",
    missing: [],
    attemptsLeft: null,
  });
});

test("a wrong code gives the attempts left the server counted, and only a whole number of them", () => {
  expect(failureOf(refused(422, "CODE_INVALID", { attempts_left: 2 }))).toEqual({
    kind: "rule",
    code: "CODE_INVALID",
    param: null,
    missing: [],
    attemptsLeft: 2,
  });
  expect(failureOf(refused(422, "TOTP_INVALID", { attempts_left: "2" }))).toEqual({
    kind: "rule",
    code: "TOTP_INVALID",
    param: null,
    missing: [],
    attemptsLeft: null,
  });
});

test("a rate limit gives the server's wait, from the body or else the header, and never invents one", () => {
  expect(failureOf(refused(429, "RATE_LIMITED", { retry_after_seconds: 30 }, 30))).toEqual({
    kind: "rateLimited",
    waitSeconds: 30,
  });
  expect(failureOf(refused(429, "RATE_LIMITED", {}, 45))).toEqual({ kind: "rateLimited", waitSeconds: 45 });
  expect(failureOf(refused(429, "RATE_LIMITED"))).toEqual({ kind: "rateLimited", waitSeconds: null });
});

test("as many requests as one may: the wait until the day's next, and none when too many are open (FQ173)", () => {
  expect(failureOf(refused(409, "INTENT_LIMIT", { retry_after_seconds: 18_000 }))).toEqual({
    kind: "intentLimit",
    waitSeconds: 18_000,
  });
  expect(failureOf(refused(409, "INTENT_LIMIT"))).toEqual({ kind: "intentLimit", waitSeconds: null });
});

test("a fact of the wrong type is left out, never trusted", () => {
  expect(failureOf(refused(409, "VERSION_CONFLICT", { current_version: "4" }))).toEqual({
    kind: "versionConflict",
    currentVersion: null,
  });
  expect(failureOf(refused(409, "STOCK_CONFLICT", { available: -1 }))).toEqual({
    kind: "stockConflict",
    available: null,
  });
  expect(failureOf(refused(422, "VERIFICATION_INCOMPLETE", { missing: [1, "branch_photo"] }))).toEqual({
    kind: "rule",
    code: "VERIFICATION_INCOMPLETE",
    param: null,
    missing: ["branch_photo"],
    attemptsLeft: null,
  });
});
