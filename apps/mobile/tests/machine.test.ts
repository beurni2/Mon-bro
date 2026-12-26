// B02's steps (src/signin/machine.ts; ux §04, spec §32, T21).
import type { Challenge } from "../src/session/api.ts";
import { blocked, failureOf, initial, reduce, type Event, type State } from "../src/signin/machine.ts";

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
    expect(
      run([
        { type: "phone", phone: "0000002" },
        { type: "submitPhone", at: 0 },
      ]),
    ).toMatchObject({
      step: "number",
      busy: false,
      error: "invalid",
    });
  });

  test("a valid number goes busy once; a second tap does nothing", () => {
    const busy = run([
      { type: "phone", phone: "00000027" },
      { type: "submitPhone", at: 0 },
    ]);
    expect(busy).toMatchObject({ step: "number", busy: true, error: null });
    expect(reduce(busy, { type: "submitPhone", at: 0 })).toBe(busy);
  });

  test("typing clears the last error", () => {
    const failed = run([
      { type: "phone", phone: "1" },
      { type: "submitPhone", at: 0 },
    ]);
    expect(reduce(failed, { type: "phone", phone: "12" })).toMatchObject({ error: null });
  });

  test("a refusal keeps the number and holds it for the server's wait, anchored when it arrived", () => {
    const state = run([
      { type: "phone", phone: "00000027" },
      { type: "submitPhone", at: 1_000 },
      { type: "failed", failure: "rateLimited", waitSeconds: 600, at: 2_000, failedAt: 2_000 },
    ]);
    expect(state).toMatchObject({
      step: "number",
      phone: "00000027",
      busy: false,
      error: "rateLimited",
      blockedUntil: 602_000,
    });
    expect(blocked(state, 601_999)).toBe(true);
    expect(reduce(state, { type: "submitPhone", at: 601_999 })).toBe(state);
    expect(reduce(state, { type: "phone", phone: "00000028" })).toMatchObject({ error: "rateLimited" });
    expect(reduce(state, { type: "waitOver", at: 601_999 })).toBe(state);
    expect(reduce(state, { type: "waitOver", at: 602_000 })).toMatchObject({ error: null, blockedUntil: null });
  });

  test("a rate limit without a wait blocks nothing", () => {
    const state = run([
      { type: "phone", phone: "00000027" },
      { type: "submitPhone", at: 0 },
      { type: "failed", failure: "rateLimited", at: 0, failedAt: 0 },
    ]);
    expect(state).toMatchObject({ error: "rateLimited", blockedUntil: null });
    expect(reduce(state, { type: "submitPhone", at: 1 })).toMatchObject({ busy: true });
  });

  test("only a rate limit sets a wait", () => {
    const state = run([
      { type: "phone", phone: "00000027" },
      { type: "submitPhone", at: 0 },
      { type: "failed", failure: "unavailable", waitSeconds: 600, at: 0, failedAt: 0 },
    ]);
    expect(state).toMatchObject({ error: "unavailable", blockedUntil: null });
  });
});

describe("the code step", () => {
  const atCode = run([
    { type: "phone", phone: "00000027" },
    { type: "submitPhone", at: 0 },
    { type: "challenge", phone: "00000027", challenge, receivedAt: 5 },
  ]);
  const checking = run(
    [
      { type: "code", code: "482916" },
      { type: "submitCode", at: 6 },
    ],
    atCode,
  );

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
    expect(
      run(
        [
          { type: "code", code: "48291" },
          { type: "submitCode", at: 0 },
        ],
        atCode,
      ),
    ).toMatchObject({ busy: false });
    expect(
      run(
        [
          { type: "code", code: "482916" },
          { type: "submitCode", at: 0 },
        ],
        atCode,
      ),
    ).toMatchObject({ busy: true });
  });

  test("a wrong or expired code clears the cells and shows one message (F06)", () => {
    const state = run(
      [
        { type: "code", code: "482916" },
        { type: "submitCode", at: 0 },
        { type: "failed", failure: "invalid", at: 0, failedAt: 0 },
      ],
      atCode,
    );
    expect(state).toMatchObject({ step: "code", code: "", busy: false, error: "invalid" });
  });

  test("going offline keeps the code typed", () => {
    const state = run(
      [
        { type: "code", code: "482916" },
        { type: "submitCode", at: 0 },
        { type: "failed", failure: "offline", at: 0, failedAt: 0 },
      ],
      atCode,
    );
    expect(state).toMatchObject({ code: "482916", error: "offline" });
  });

  test("a failure keeps when it arrived and what it answered: the number, the code, or a new code (F02, F04)", () => {
    const sent = run([
      { type: "phone", phone: "00000027" },
      { type: "submitPhone", at: 0 },
      { type: "failed", failure: "offline", at: 100, failedAt: 1_000 },
    ]);
    expect(sent).toMatchObject({ error: "offline", failedAt: 1_000, failedAction: "send" });
    expect(reduce(checking, { type: "failed", failure: "unavailable", at: 200, failedAt: 2_000 })).toMatchObject({
      failedAt: 2_000,
      failedAction: "verify",
    });
    const resending = reduce(atCode, { type: "resend", at: 7 });
    expect(reduce(resending, { type: "failed", failure: "offline", at: 300, failedAt: 3_000 })).toMatchObject({
      failedAt: 3_000,
      failedAction: "resend",
    });
  });

  test("the next try, or typing, clears the failure's time and action; a rate limit's wait keeps them", () => {
    const failed = reduce(checking, { type: "failed", failure: "offline", at: 200, failedAt: 2_000 });
    const cleared = { failedAt: null, failedAction: null };
    expect(reduce(failed, { type: "submitCode", at: 300 })).toMatchObject({ busy: true, ...cleared });
    expect(reduce(failed, { type: "resend", at: 300 })).toMatchObject({ resending: true, ...cleared });
    expect(reduce(failed, { type: "code", code: "48291" })).toMatchObject({ error: null, ...cleared });
    expect(reduce(failed, { type: "changeNumber" })).toMatchObject({ step: "number", ...cleared });
    const limited = reduce(checking, {
      type: "failed",
      failure: "rateLimited",
      waitSeconds: 60,
      at: 200,
      failedAt: 2_000,
    });
    expect(reduce(limited, { type: "code", code: "48291" })).toMatchObject({
      error: "rateLimited",
      failedAt: 2_000,
      failedAction: "verify",
    });
    expect(reduce(limited, { type: "changeNumber" })).toMatchObject({ error: "rateLimited", failedAt: 2_000 });
    expect(reduce(limited, { type: "waitOver", at: 60_200 })).toMatchObject({ error: null, ...cleared });
  });

  test("changing the number goes back to the number, keeping it", () => {
    expect(reduce(atCode, { type: "changeNumber" })).toEqual(initial("00000027"));
  });

  test("while the code is checked, nothing else starts: no resend, no change of number", () => {
    expect(reduce(checking, { type: "changeNumber" })).toBe(checking);
    expect(reduce(checking, { type: "resend", at: 7 })).toBe(checking);
  });

  test("a resend is its own busy state, and it holds the code's button", () => {
    const resending = reduce(atCode, { type: "resend", at: 7 });
    expect(resending).toMatchObject({ resending: true, busy: false });
    expect(
      run(
        [
          { type: "code", code: "482916" },
          { type: "submitCode", at: 8 },
        ],
        resending,
      ),
    ).toMatchObject({
      busy: false,
    });
    expect(reduce(resending, { type: "changeNumber" })).toBe(resending);
    expect(reduce(resending, { type: "failed", failure: "offline", at: 9, failedAt: 9 })).toMatchObject({
      resending: false,
      error: "offline",
    });
  });

  test("a rate limit's wait outlives a change of number", () => {
    const limited = reduce(atCode, { type: "failed", failure: "rateLimited", waitSeconds: 60, at: 10, failedAt: 10 });
    expect(reduce(limited, { type: "changeNumber" })).toMatchObject({
      step: "number",
      error: "rateLimited",
      blockedUntil: 60_010,
    });
  });

  test("a resumed challenge says so (Vérification interrompue), with its own number", () => {
    expect(run([{ type: "resume", phone: "00000027", challenge, receivedAt: 5 }])).toMatchObject({
      step: "code",
      phone: "00000027",
      resumed: true,
    });
  });

  test("a resume arriving after the person typed or sent something changes nothing", () => {
    const typed = run([{ type: "phone", phone: "0000002" }]);
    expect(reduce(typed, { type: "resume", phone: "00000027", challenge, receivedAt: 5 })).toBe(typed);
    expect(reduce(atCode, { type: "resume", phone: "00000099", challenge, receivedAt: 5 })).toBe(atCode);
  });

  test("the code step keeps the number the code went to, not one typed while it was sent", () => {
    const sending = run([
      { type: "phone", phone: "00000027" },
      { type: "submitPhone", at: 0 },
    ]);
    expect(reduce(sending, { type: "phone", phone: "00000099" })).toBe(sending);
    expect(reduce(sending, { type: "challenge", phone: "00000027", challenge, receivedAt: 5 })).toMatchObject({
      phone: "00000027",
    });
  });

  test("fewer than six digits says so, on the field, and sends nothing", () => {
    expect(
      run(
        [
          { type: "code", code: "48291" },
          { type: "submitCode", at: 6 },
        ],
        atCode,
      ),
    ).toMatchObject({
      busy: false,
      error: "incomplete",
    });
  });

  test("signed in is the end; nothing reopens it", () => {
    const done = reduce(atCode, { type: "signedIn" });
    expect(done).toEqual({ step: "done" });
    expect(reduce(done, { type: "challenge", phone: "00000027", challenge, receivedAt: 6 })).toBe(done);
    expect(reduce(done, { type: "failed", failure: "offline", at: 0, failedAt: 0 })).toBe(done);
    expect(reduce(done, { type: "waitOver", at: 0 })).toBe(done);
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
