// The command path's pure parts (T54): the receipt's hash, the key's form and `If-Match`. The
// receipts themselves, over Postgres, are tested in tests/src/geography/studio.test.ts.
import { describe, expect, it } from "vitest";
import { canonicalJson, idempotencyKey, ifMatch, requestHash } from "./command.ts";

describe("the receipt's hash", () => {
  it("reads a body the same whatever order its keys were written in, at every depth", () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { f: 1, e: 2 }], c: "x" } })).toBe(
      '{"a":{"c":"x","d":[3,{"e":2,"f":1}]},"b":1}',
    );
    expect(requestHash("POST", "/v1/x", { a: 1, b: 2 }).equals(requestHash("post", "/v1/x", { b: 2, a: 1 }))).toBe(
      true,
    );
  });

  it("keeps a list's order, and tells apart a changed value, path or method", () => {
    const hash = requestHash("POST", "/v1/x", { ids: ["a", "b"] });
    expect(hash).toHaveLength(32);
    expect(hash.equals(requestHash("POST", "/v1/x", { ids: ["b", "a"] }))).toBe(false);
    expect(hash.equals(requestHash("POST", "/v1/y", { ids: ["a", "b"] }))).toBe(false);
    expect(hash.equals(requestHash("PUT", "/v1/x", { ids: ["a", "b"] }))).toBe(false);
    expect(hash.equals(requestHash("POST", "/v1/x", { ids: ["a", "b"], extra: null }))).toBe(false);
  });

  it("reads the path without its query, and a missing body as null", () => {
    expect(requestHash("POST", "/v1/x?a=1", {}).equals(requestHash("POST", "/v1/x", {}))).toBe(true);
    expect(requestHash("POST", "/v1/x", undefined).equals(requestHash("POST", "/v1/x", null))).toBe(true);
    expect(requestHash("POST", "/v1/x", undefined).equals(requestHash("POST", "/v1/x", {}))).toBe(false);
  });

  it("keeps a string's own characters, so two texts that look alike are two commands", () => {
    expect(requestHash("POST", "/v1/x", { r: "Motif" }).equals(requestHash("POST", "/v1/x", { r: "Motif " }))).toBe(
      false,
    );
    expect(canonicalJson({ r: "é " })).toBe(JSON.stringify({ r: "é " }));
  });
});

describe("the headers a command reads", () => {
  it("takes an Idempotency-Key that is a UUID, in lower case, and nothing else", () => {
    expect(idempotencyKey("8F14E45F-CEEA-4E7A-9C2B-1A2B3C4D5E6F")).toBe("8f14e45f-ceea-4e7a-9c2b-1a2b3c4d5e6f");
    for (const bad of [
      undefined,
      "",
      "abc",
      "8f14e45f-ceea-4e7a-9c2b-1a2b3c4d5e6",
      ["8f14e45f-ceea-4e7a-9c2b-1a2b3c4d5e6f"],
    ]) {
      expect(idempotencyKey(bad)).toBeUndefined();
    }
  });

  it("takes If-Match as the contract writes it: a version from 1, in quotes", () => {
    expect(ifMatch('"3"')).toBe(3);
    expect(ifMatch('"1234567890"')).toBe(1234567890);
    for (const bad of [undefined, "3", '"0"', '"03"', 'W/"3"', '"12345678901"', '"3", "4"']) {
      expect(ifMatch(bad)).toBeUndefined();
    }
  });
});
