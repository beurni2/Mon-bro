import { describe, expect, it } from "vitest";

import { askedBy, stillAsked } from "./live-search.ts";

describe("what a search's form asks for", () => {
  it("is its fields in order, trimmed, without the empty ones", () => {
    expect(
      askedBy([
        ["doublon", "var_a"],
        ["q", "  télé   43 "],
        ["statut", ""],
        ["categorie", "cat_tv"],
      ]),
    ).toBe("doublon=var_a&q=t%C3%A9l%C3%A9+43&categorie=cat_tv");
    expect(askedBy([["q", "   "]])).toBe("");
  });

  it("never carries a file", () => {
    expect(askedBy([["fichier", new File(["x"], "x.png")]])).toBe("");
  });
});

describe("what was asked and isn't shown yet", () => {
  it("is what was asked after what the page shows", () => {
    expect(stillAsked(["q=t", "q=te", "q=tel"], "q=te")).toEqual(["q=tel"]);
    expect(stillAsked(["q=t", "", "q=t"], "q=t")).toEqual([]);
  });

  it("is nothing of the form's when it never asked for that", () => {
    expect(stillAsked(["q=t"], "")).toBeNull();
    expect(stillAsked([], "q=t")).toBeNull();
  });
});
