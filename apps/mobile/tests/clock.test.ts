// The resend wait comes from the server's times (T1, T21): the phone's wall clock can be hours off
// and the wait is the same.
import { countdown, secondsUntil } from "../src/signin/clock.ts";

const serverTime = "2026-12-08T08:00:00.000Z";
const resendAt = "2026-12-08T08:00:42.000Z";

describe("secondsUntil", () => {
  test("counts from the answer's server_time, not the phone's clock", () => {
    // A phone three hours behind and one a day ahead see the same 42 seconds on arrival.
    const behind = Date.parse("2026-12-08T05:00:00.000Z");
    const ahead = Date.parse("2026-12-09T08:00:00.000Z");
    expect(secondsUntil(resendAt, { serverTime, receivedAt: behind }, behind)).toBe(42);
    expect(secondsUntil(resendAt, { serverTime, receivedAt: ahead }, ahead)).toBe(42);
  });

  test("runs down with the time elapsed since the answer arrived", () => {
    const receivedAt = 1_000_000;
    const anchor = { serverTime, receivedAt };
    expect(secondsUntil(resendAt, anchor, receivedAt + 1)).toBe(42);
    expect(secondsUntil(resendAt, anchor, receivedAt + 41_001)).toBe(1);
    expect(secondsUntil(resendAt, anchor, receivedAt + 42_000)).toBe(0);
    expect(secondsUntil(resendAt, anchor, receivedAt + 600_000)).toBe(0);
  });
});

describe("countdown", () => {
  test("shows minutes and seconds as the frame does", () => {
    expect(countdown(42)).toBe("00:42");
    expect(countdown(60)).toBe("01:00");
    expect(countdown(0)).toBe("00:00");
    expect(countdown(-3)).toBe("00:00");
  });
});
