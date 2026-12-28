// How ci's parts of these tests are shared out (../parts.ts; ADR-074; T58).
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { dealt, SECONDS } from "../parts.ts";

const long = Object.keys(SECONDS);
const short = Array.from({ length: 190 }, (_, file) => `src/pro/short-${String(file)}.test.ts`);
const files = [...short, ...long];

describe("the parts of the database's tests", () => {
  it.each([1, 2, 3, 4, 5, 300])("hold each file once between them, in %i", (parts) => {
    const hands = dealt(files, parts);
    expect(hands).toHaveLength(parts);
    expect(hands.flat().sort()).toEqual([...files].sort());
  });

  it("are the same on each machine, whatever order its files come in", () => {
    expect(dealt([...files].reverse(), 4)).toEqual(dealt(files, 4));
  });

  it("take about as long as each other", () => {
    const seconds = dealt(files, 4).map((hand) => hand.reduce((sum, file) => sum + (SECONDS[file] ?? 4), 0));
    expect(Math.max(...seconds) - Math.min(...seconds)).toBeLessThanOrEqual(4);
  });

  it("name no long file that's gone", () => {
    const gone = long.filter((file) => !existsSync(fileURLToPath(new URL(`../../${file}`, import.meta.url))));
    expect(gone).toEqual([]);
  });
});
