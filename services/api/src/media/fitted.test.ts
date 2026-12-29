// A storefront photo's public copy (ADR-056; spec §18; ux W03, B31): one JPEG of the whole picture, its
// longer side at most 1200 pixels and never enlarged, laid on white, with no metadata, even when the bytes
// it's given carry some (its own proof, not only ./check.ts's).
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { FITTED_SIDE, fitted, SMALL_SIDE } from "./fitted.ts";
import { PLANTED_TEXTS, plantedPhoto } from "./testing.ts";

const contains = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(text);

describe("a storefront photo's public copy (ADR-056)", () => {
  it("is a JPEG of the whole picture, its longer side 1200 pixels, with no metadata from a photo that has some", async () => {
    const original = await plantedPhoto(2400, 1600, "jpeg");
    expect(contains(original, "PlantedCamera")).toBe(true);
    const made = await fitted(original);
    expect(FITTED_SIDE).toBe(1200);
    const metadata = await sharp(made.bytes).metadata();
    expect([metadata.format, metadata.width, metadata.height]).toEqual(["jpeg", 1200, 800]);
    expect([made.width, made.height]).toEqual([1200, 800]);
    expect([metadata.exif, metadata.xmp, metadata.icc, metadata.iptc, metadata.orientation]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    for (const text of [...PLANTED_TEXTS, "Exif", "http://ns.adobe.com"]) {
      expect(contains(made.bytes, text), text).toBe(false);
    }
  });

  it("keeps a tall picture whole, and never enlarges a small one", async () => {
    const tall = await fitted(await plantedPhoto(600, 1800, "webp"));
    expect([tall.width, tall.height]).toEqual([400, 1200]);
    const small = await fitted(await plantedPhoto(500, 320, "png"));
    expect([small.width, small.height]).toEqual([500, 320]);
  });

  it("is as small as it's asked, for a photo's small copy, private or public (T52): 640 pixels, a fraction of the bytes, with no metadata", async () => {
    const original = await plantedPhoto(2400, 1600, "jpeg");
    const small = await fitted(original, SMALL_SIDE);
    expect(SMALL_SIDE).toBe(640);
    expect([small.width, small.height]).toEqual([640, 427]);
    expect(small.bytes.length * 4).toBeLessThan((await fitted(original)).bytes.length * 2);
    for (const text of [...PLANTED_TEXTS, "Exif"]) expect(contains(small.bytes, text), text).toBe(false);
  });

  it("lays a transparent picture on white", async () => {
    const made = await fitted(await plantedPhoto(400, 400, "png", { r: 0, g: 0, b: 0, alpha: 0 }));
    const { data } = await sharp(made.bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([data[0], data[1], data[2]].every((value) => (value ?? 0) > 235)).toBe(true);
  });

  it("refuses a file that isn't a picture", async () => {
    await expect(fitted(new TextEncoder().encode("not a picture"))).rejects.toThrow();
  });
});
