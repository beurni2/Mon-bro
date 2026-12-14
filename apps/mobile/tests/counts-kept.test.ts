// B05 under the api lane's count limit (docs/plans/stage-2-app-requests.md, "After the count limit"):
// the counts kept from reads in the same zones, within the server's 10-minute window.
import { COUNTS_WINDOW_MS, countsKept } from "../src/api/requests.ts";

const NOW = 1_000_000_000;

test("the newest count read for an entry within the window is kept, whichever read came first in the cache", () => {
  const reads = [
    { counts: { a: 4, b: 1 }, at: NOW - 60_000 },
    { counts: { a: 2 }, at: NOW - 5 * 60_000 },
  ];
  // Until the oldest count kept leaves the window: here both come from the newest read.
  const until = NOW - 60_000 + COUNTS_WINDOW_MS;
  expect(countsKept(reads, ["a", "b", "c"], NOW)).toEqual({ counts: { a: 4, b: 1 }, until });
  expect(countsKept([...reads].reverse(), ["a", "b", "c"], NOW)).toEqual({ counts: { a: 4, b: 1 }, until });
  // Each count from its newest read: the window ends with the oldest of them.
  expect(countsKept([...reads, { counts: { c: 7 }, at: NOW - 8 * 60_000 }], ["a", "c"], NOW)).toEqual({
    counts: { a: 4, c: 7 },
    until: NOW - 8 * 60_000 + COUNTS_WINDOW_MS,
  });
});

test("a read at the window's end, a read never answered and an entry never counted keep nothing", () => {
  expect(countsKept([{ counts: { a: 4 }, at: NOW - COUNTS_WINDOW_MS }], ["a"], NOW)).toBeNull();
  expect(countsKept([{ counts: { a: 4 }, at: NOW - COUNTS_WINDOW_MS + 1 }], ["a"], NOW)).toEqual({
    counts: { a: 4 },
    until: NOW + 1,
  });
  expect(
    countsKept(
      [
        { counts: undefined, at: NOW },
        { counts: { a: 4 }, at: 0 },
      ],
      ["a"],
      NOW,
    ),
  ).toBeNull();
  expect(countsKept([{ counts: { a: 4 }, at: NOW }], ["b", "constructor"], NOW)).toBeNull();
});

test("zero stays zero", () => {
  expect(countsKept([{ counts: { a: 0 }, at: NOW }], ["a"], NOW)).toEqual({
    counts: { a: 0 },
    until: NOW + COUNTS_WINDOW_MS,
  });
});
