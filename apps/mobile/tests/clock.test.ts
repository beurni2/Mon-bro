// The resend wait comes from the server's times (T1, T21): the phone's wall clock can be hours off
// and the wait is the same.
import { waitText } from "../src/screens/failures.ts";
import { countdown, secondsLeft, secondsUntil, stopwatch } from "../src/signin/clock.ts";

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

describe("stopwatch", () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: Date.parse("2026-12-08T08:00:00.000Z") });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test("the phone's time set back takes nothing away: what passed is what its steady clock counted (T1)", () => {
    const start = stopwatch();
    jest.advanceTimersByTime(10_000);
    expect(stopwatch() - start).toBe(10_000);
    jest.setSystemTime(Date.now() - 3_600_000);
    expect(stopwatch() - start).toBe(10_000);
    jest.advanceTimersByTime(20_000);
    expect(stopwatch() - start).toBe(30_000);
  });

  test("the phone asleep, its steady clock stopped, counts too, after its time was set back as well", () => {
    const start = stopwatch();
    jest.setSystemTime(Date.now() - 3_600_000);
    expect(stopwatch() - start).toBe(0);
    // Asleep for five minutes: only the time of day moves.
    jest.setSystemTime(Date.now() + 300_000);
    expect(stopwatch() - start).toBe(300_000);
  });

  test("the phone's time set forward ends a wait early, and never makes one", () => {
    const ends = stopwatch() + 60_000;
    jest.setSystemTime(Date.now() + 3_600_000);
    expect(secondsLeft(ends, stopwatch())).toBe(0);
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

describe("secondsLeft", () => {
  test("counts a rate limit's wait down from where it was anchored, never below zero", () => {
    expect(secondsLeft(null, 5)).toBe(0);
    expect(secondsLeft(600_000, 0)).toBe(600);
    expect(secondsLeft(600_000, 599_001)).toBe(1);
    expect(secondsLeft(600_000, 600_000)).toBe(0);
    expect(secondsLeft(600_000, 700_000)).toBe(0);
  });
});

describe("waitText", () => {
  test("a wait under an hour reads as the frame's countdown, a longer one in whole hours", () => {
    expect(waitText(42)).toBe("00:42");
    expect(waitText(3599)).toBe("59:59");
    expect(waitText(3600)).toBe("1 h");
    expect(waitText(3601)).toBe("2 h");
    expect(waitText(86_400)).toBe("24 h");
  });
});
