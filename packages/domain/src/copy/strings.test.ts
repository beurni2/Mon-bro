import { describe, expect, it } from "vitest";
import { audienceOf, isStringFile, readEntries, StringFileError } from "./strings.ts";

describe("which files are string files (ADR-028)", () => {
  it.each([
    "apps/mobile/src/strings/buyer.json",
    "apps/mobile/src/strings/pro.campaign.json",
    "apps/studio/strings/studio.json",
    "strings/shared.json",
    "apps/site/strings/notes.json",
    // Any file in a strings/ folder, so none sits there unread: the lint fails on these.
    "apps/mobile/src/strings/buyer.ts",
    "apps/mobile/src/strings/fr/buyer.json",
    "apps/mobile/src/strings/buyer.json5",
    "apps/mobile/src/Strings/buyer.json",
  ])("%s is one", (path) => {
    expect(isStringFile(path)).toBe(true);
  });

  it.each(["apps/mobile/src/mystrings/buyer.json", "apps/mobile/package.json", "strings.json"])("%s isn't", (path) => {
    expect(isStringFile(path)).toBe(false);
  });
});

describe("the audience a file's name gives", () => {
  it.each([
    ["a/strings/buyer.json", "buyer"],
    ["a/strings/pro.json", "pro"],
    ["a/strings/studio.json", "studio"],
    ["a/strings/shared.json", "shared"],
    ["a/strings/buyer.campaign-detail.json", "buyer"],
  ])("%s: %s", (path, audience) => {
    expect(audienceOf(path)).toBe(audience);
  });

  it.each([
    "a/strings/notes.json",
    "a/strings/Buyer.json",
    "a/Strings/buyer.json",
    "a/strings/buyer.a.b.json",
    "a/strings/.json",
    "a/strings/fr/buyer.json",
    "a/strings/buyer.ts",
    "a/strings/buyer.json5",
    "a/buyer.json",
  ])("%s: none", (path) => {
    expect(audienceOf(path)).toBeNull();
  });
});

describe("reading a string file", () => {
  it("reads nested values with their dotted keys, in order", () => {
    const content = JSON.stringify({
      home: { title: "Accueil", empty: { prices: "Aucun prix récent dans tes zones." } },
      cta: "Continuer",
    });
    expect(readEntries(content)).toEqual([
      { key: "home.title", text: "Accueil" },
      { key: "home.empty.prices", text: "Aucun prix récent dans tes zones." },
      { key: "cta", text: "Continuer" },
    ]);
  });

  it.each([
    ["not JSON", "{", "not valid JSON"],
    ["an array", "[]", "a JSON object of keys"],
    ["a number", JSON.stringify({ a: 1 }), "a is neither a string nor an object of strings"],
    ["a list", JSON.stringify({ a: { b: ["x"] } }), "a.b is neither"],
    ["null", JSON.stringify({ a: null }), "a is neither"],
    ["a key with a dot", JSON.stringify({ "refund.confirmed": "Remboursé" }), "isn't a plain identifier"],
    ["an empty key", JSON.stringify({ "": "x" }), "isn't a plain identifier"],
  ])("fails on %s", (_, content, message) => {
    expect(() => readEntries(content)).toThrow(StringFileError);
    expect(() => readEntries(content)).toThrow(message);
  });
});
