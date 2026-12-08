// B02's steps (src/signin/machine.ts; ux §04, spec §32, T21).
import type { Challenge } from "../src/session/api.ts";
import { failureOf, initial, reduce, type Event, type State } from "../src/signin/machine.ts";

const challenge: Challenge = {
  challenge_id: "00000000-0000-4000-8000-000000000001",
  phone_suffix: "27",
  expires_at: "2026-12-08T08:10:00.000Z",
  resend_available_at: "2026-12-08T08:00:42.000Z",
  server_time: "2026-12-08T08:00:00.000Z",
};

const run = (events: Event[], from: State = initial()) => events.reduce(reduce, from);

describe("the number step", () => {
  test("refuses anything but eight digits before calling the API", () => {
    expect(run([{ type: "phone", phone: "0000002" }, { type: "submitPhone" }])).toMatchObject({
      step: "number",
      busy: false,
      error: "invalid",
    });
  });

  test("a valid number goes busy once; a second tap does nothing", () => {
    const busy = run([{ type: "phone", phone: "00000027" }, { type: "submitPhone" }]);
    expect(busy).toMatchObject({ step: "number", busy: true, error: null });
    expect(reduce(busy, { type: "submitPhone" })).toBe(busy);
  });

  test("typing clears the last error", () => {
    const failed = run([{ type: "phone", phone: "1" }, { type: "submitPhone" }]);
    expect(reduce(failed, { type: "phone", phone: "12" })).toMatchObject({ error: null });
  });

  test("a refusal keeps the number and says why, with the server's wait", () => {
    const state = run([
      { type: "phone", phone: "00000027" },
      { type: "submitPhone" },
      { type: "failed", failure: "rateLimited", retryAfter: 600 },
    ]);
    expect(state).toMatchObject({
      step: "number",
      phone: "00000027",
      busy: false,
      error: "rateLimited",
      retryAfter: 600,
    });
  });
});

describe("the code step", () => {
  const atCode = run([
    { type: "phone", phone: "00000027" },
    { type: "submitPhone" },
    { type: "challenge", challenge, receivedAt: 5 },
  ]);

  test("the challenge opens the code step, anchored on the server's time", () => {
    expect(atCode).toMatchObject({
      step: "code",
      phone: "00000027",
      code: "",
      busy: false,
      resumed: false,
      anchor: { serverTime: challenge.server_time, receivedAt: 5 },
    });
  });

  test("the code is sent only when it has six digits", () => {
    expect(run([{ type: "code", code: "48291" }, { type: "submitCode" }], atCode)).toMatchObject({ busy: false });
    expect(run([{ type: "code", code: "482916" }, { type: "submitCode" }], atCode)).toMatchObject({ busy: true });
  });

  test("a wrong or expired code clears the cells and shows one message (F06)", () => {
    const state = run(
      [{ type: "code", code: "482916" }, { type: "submitCode" }, { type: "failed", failure: "invalid" }],
      atCode,
    );
    expect(state).toMatchObject({ step: "code", code: "", busy: false, error: "invalid" });
  });

  test("going offline keeps the code typed", () => {
    const state = run(
      [{ type: "code", code: "482916" }, { type: "submitCode" }, { type: "failed", failure: "offline" }],
      atCode,
    );
    expect(state).toMatchObject({ code: "482916", error: "offline" });
  });

  test("changing the number goes back to the number, keeping it", () => {
    expect(reduce(atCode, { type: "changeNumber" })).toEqual(initial("00000027"));
  });

  test("a resumed challenge says so (Vérification interrompue)", () => {
    expect(run([{ type: "challenge", challenge, receivedAt: 5, resumed: true }])).toMatchObject({ resumed: true });
  });

  test("signed in is the end; nothing reopens it", () => {
    const done = reduce(atCode, { type: "signedIn" });
    expect(done).toEqual({ step: "done" });
    expect(reduce(done, { type: "challenge", challenge, receivedAt: 6 })).toBe(done);
    expect(reduce(done, { type: "failed", failure: "offline" })).toBe(done);
  });
});

describe("failureOf", () => {
  test("maps the contract's codes to what B02 says", () => {
    expect(failureOf("CODE_INVALID")).toBe("invalid");
    expect(failureOf("CODE_EXPIRED")).toBe("invalid");
    expect(failureOf("INVALID_REQUEST")).toBe("invalid");
    expect(failureOf("RATE_LIMITED")).toBe("rateLimited");
    expect(failureOf("INTERNAL")).toBe("unavailable");
    expect(failureOf(undefined)).toBe("unavailable");
  });
});
