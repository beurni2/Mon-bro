// What the account at the partner changed by between two of its statements, and which of those changes still stand
// (./partner-account.ts; docs/plans/stage-4-off-statement.md section 2).
import { describe, expect, it } from "vitest";
import { standing, type Change } from "./partner-account.ts";

/** A change for each night of `sums`, less than nothing for money that left; none on a night of 0. */
const nights = (...sums: number[]): Change[] =>
  sums.flatMap((xof, index) =>
    xof === 0 ? [] : [{ day: `2027-01-0${String(index + 1)}`, statementId: `stm_${String(index + 1)}`, xof }],
  );
/** What stands of them, as the day and the sum of each. */
const left = (...sums: number[]): string[] =>
  standing(nights(...sums)).map(({ day, xof }) => `${day.slice(-1)}: ${String(xof)}`);

describe("a change with no line stands until the same sum goes the other way", () => {
  it.each<[string, number[], string[]]>([
    ["nothing changed", [0, 0, 0], []],
    ["money left", [0, -500, 0], ["2: -500"]],
    ["it came back, some nights later", [-500, 0, 0, 500], []],
    ["money came, and went the same way", [0, 700, -700], []],
    ["another sum came back", [-500, 0, 400], ["1: -500", "3: 400"]],
    ["the sum of two came back", [-500, -300, 800], ["1: -500", "2: -300", "3: 800"]],
    ["the same sum left twice and came back once: the earliest ends", [-500, -500, 500], ["2: -500"]],
    ["it left, came back and left again", [-500, 500, -500], ["3: -500"]],
    ["it came back twice", [-500, 500, 500], ["3: 500"]],
    ["one is put back past another", [-500, -300, 500], ["2: -300"]],
  ])("%s", (_, sums, expected) => {
    expect(left(...sums)).toEqual(expected);
  });

  it("whatever the nights: what stands adds up to what changed, no two of them are opposite, and none is new", () => {
    const sums = [0, 300, -300, 500, -500, 800, -800];
    let seen = 0;
    const every = (length: number): number[][] =>
      length === 0 ? [[]] : every(length - 1).flatMap((some) => sums.map((sum) => [...some, sum]));
    for (const some of every(5)) {
      const changes = nights(...some);
      const stands = standing(changes);
      const total = (of: readonly Change[]) => of.reduce((sum, { xof }) => sum + xof, 0);
      const same =
        total(stands) === total(changes) &&
        stands.every((one) => changes.includes(one) && !stands.some((other) => other.xof === -one.xof));
      if (!same) throw new Error(some.join());
      seen += 1;
    }
    expect(seen).toBe(7 ** 5);
  });
});
