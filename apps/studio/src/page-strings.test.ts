import { describe, expect, it } from "vitest";

import { both } from "./page-strings.ts";

describe("Studio's two files of sentences", () => {
  it("are one, section by section", () => {
    expect(both({ a: { x: "1", in: { y: "2" } }, b: "3" }, { a: { in: { z: "4" } }, c: "5" })).toEqual({
      a: { x: "1", in: { y: "2", z: "4" } },
      b: "3",
      c: "5",
    });
  });

  it("never hold the same key twice, as a sentence or as a section", () => {
    expect(() => both({ a: { x: "1" } }, { a: { x: "1" } })).toThrow("a.x is in both files");
    expect(() => both({ a: { x: "1" } }, { a: { x: { y: "1" } } })).toThrow("a.x is in both files");
    expect(() => both({ a: { x: { y: "1" } } }, { a: { x: "1" } })).toThrow("a.x is in both files");
  });
});
