// The server's wait after too many tries, as every form counts it down (src/ui/useWaitDown.ts).
import { act, renderHook } from "@testing-library/react-native";

import { useWaitDown } from "../src/ui/useWaitDown.ts";

beforeEach(() => {
  jest.useFakeTimers({ now: Date.parse("2026-12-08T08:00:00.000Z") });
});
afterEach(() => {
  jest.useRealTimers();
});

const pass = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

test("a wait runs in the seconds the server gave, though the phone's clock is set back meanwhile (T1)", async () => {
  const notice = { wait: 42 };
  const ended = jest.fn();
  const { result } = await renderHook(() => useWaitDown(notice, ended));
  expect(result.current).toBe(42);
  await pass(10_000);
  expect(result.current).toBe(32);
  jest.setSystemTime(Date.now() - 3_600_000);
  await pass(31_000);
  expect(result.current).toBe(1);
  expect(ended).not.toHaveBeenCalled();
  await pass(1_000);
  expect(ended).toHaveBeenCalledTimes(1);
  expect(ended).toHaveBeenCalledWith(notice);
});

test("a wait that starts once the phone's clock was set back runs in the server's seconds too (T1)", async () => {
  jest.setSystemTime(Date.now() - 3_600_000);
  const ended = jest.fn();
  const notice = { wait: 3 };
  const { result } = await renderHook(() => useWaitDown(notice, ended));
  await pass(2_000);
  expect(result.current).toBe(1);
  expect(ended).not.toHaveBeenCalled();
  await pass(1_000);
  expect(ended).toHaveBeenCalledTimes(1);
});
