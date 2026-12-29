// An image's state and its public squares as the photo library reads them (./catalog-images.ts;
// ADR-046): the state from the upload and Studio's decision, never stored twice; the squares smallest
// first, at their versioned paths on the storage host; and a public card's image, with its shape. The operations are tested against Postgres
// (tests/src/catalog/images.test.ts).
import { describe, expect, it } from "vitest";
import { catalogImageOf, sizesOf, stateOf } from "./catalog-images.ts";
import { fakeStorage, FAKE_STORAGE_BASE } from "./storage/testing.ts";

describe("stateOf", () => {
  it("reads the upload's status until Studio decides, then the decision", () => {
    expect(stateOf({ status: "pending", decision: null })).toBe("uploading");
    expect(stateOf({ status: "processing", decision: null })).toBe("checking");
    expect(stateOf({ status: "ready", decision: null })).toBe("to_review");
    expect(stateOf({ status: "rejected", decision: null })).toBe("refused");
    for (const decision of ["approved", "rejected", "revoked"] as const) {
      expect(stateOf({ status: "ready", decision })).toBe(decision);
    }
  });

  it("throws on a discarded library upload, which retention never makes", () => {
    expect(() => stateOf({ status: "discarded", decision: null })).toThrow(/discarded/u);
  });
});

describe("sizesOf", () => {
  it("names each square made, smallest first, at its derivatives' number", () => {
    const image = { id: "img_a", derivatives: 3, sides: [1200, 160, 640, 320] };
    expect(sizesOf(fakeStorage(), image)).toEqual(
      [160, 320, 640, 1200].map((side) => ({
        width: side,
        url: `${FAKE_STORAGE_BASE}/object/public/monbro-public/catalog/img_a/3/${String(side)}.jpg`,
      })),
    );
  });
});

describe("catalogImageOf", () => {
  const image = { id: "img_a", kind: "exact", alt_text: "Un ventilateur", derivatives: 1, sides: [160] } as const;
  const shown = { ...image, sides: [...image.sides] };

  it("answers the photograph's width and height together, or neither when they aren't known", () => {
    expect(catalogImageOf(fakeStorage(), { ...shown, width: 1600, height: 900 })).toMatchObject({
      width: 1600,
      height: 900,
    });
    const unknown = catalogImageOf(fakeStorage(), { ...shown, width: null, height: null });
    expect(Object.keys(unknown).sort()).toEqual(["alt_text", "id", "kind", "sizes"]);
  });
});
