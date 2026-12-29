// An approved catalog photograph's public squares (ADR-046; cat §4.2; FQ56): four, 160 to 1200 pixels
// a side, JPEG with no metadata, the whole picture contained on white with the same margin on every
// side, whether the picture is wide, tall or transparent.
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { checkFile } from "./check.ts";
import { marginOf, SQUARE_SIDES, squares } from "./squares.ts";
import { plantedPhoto } from "./testing.ts";

const contains = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(text);

/** The square's pixels, as RGB rows. */
async function pixels(bytes: Uint8Array) {
  const { data, info } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => {
    const offset = (y * info.width + x) * 3;
    return [data[offset] ?? 0, data[offset + 1] ?? 0, data[offset + 2] ?? 0];
  };
  return { width: info.width, height: info.height, at };
}

/** Near white, allowing JPEG's ringing at an edge. */
const white = ([r, g, b]: number[]) => (r ?? 0) > 235 && (g ?? 0) > 235 && (b ?? 0) > 235;

/** The picture's box in the square: the first and last rows and columns that aren't white. */
async function box(bytes: Uint8Array) {
  const { width, height, at } = await pixels(bytes);
  const row = (y: number) => Array.from({ length: width }, (_, x) => at(x, y)).some((p) => !white(p));
  const column = (x: number) => Array.from({ length: height }, (_, y) => at(x, y)).some((p) => !white(p));
  const rows = Array.from({ length: height }, (_, y) => y).filter(row);
  const columns = Array.from({ length: width }, (_, x) => x).filter(column);
  return {
    top: rows[0] ?? -1,
    bottom: height - 1 - (rows.at(-1) ?? -1),
    left: columns[0] ?? -1,
    right: width - 1 - (columns.at(-1) ?? -1),
  };
}

describe("a catalog photograph's squares (ADR-046)", () => {
  it("are four JPEG squares, 160 to 1200 pixels a side, smallest first, with no metadata", async () => {
    const original = await plantedPhoto(1600, 1200, "jpeg");
    expect(contains(original, "PlantedCamera")).toBe(true);
    const made = await squares(original);
    expect(made.map((square) => square.side)).toEqual([...SQUARE_SIDES]);
    expect(SQUARE_SIDES).toEqual([160, 320, 640, 1200]);
    for (const square of made) {
      const metadata = await sharp(square.bytes).metadata();
      expect([metadata.format, metadata.width, metadata.height]).toEqual(["jpeg", square.side, square.side]);
      expect([metadata.exif, metadata.xmp, metadata.icc, metadata.iptc, metadata.orientation]).toEqual([
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
      ]);
      for (const text of ["PlantedCamera", "PlantedCopyright", "PlantedXmpAuthor", "Exif", "http://ns.adobe.com"]) {
        expect(contains(square.bytes, text), `${String(square.side)} ${text}`).toBe(false);
      }
    }
  });

  it("contain a wide picture whole, touching the margin left and right, centred top and bottom", async () => {
    const made = await squares(await plantedPhoto(1600, 400, "png"));
    for (const square of made) {
      const margin = marginOf(square.side);
      const inner = square.side - 2 * margin;
      const found = await box(square.bytes);
      expect(Math.abs(found.left - margin), `${String(square.side)} left`).toBeLessThanOrEqual(1);
      expect(Math.abs(found.right - margin), `${String(square.side)} right`).toBeLessThanOrEqual(1);
      // A quarter of the inner square high, centred: the same space above and below.
      const band = (square.side - inner / 4) / 2;
      expect(Math.abs(found.top - band), `${String(square.side)} top`).toBeLessThanOrEqual(2);
      expect(Math.abs(found.top - found.bottom), `${String(square.side)} centred`).toBeLessThanOrEqual(1);
    }
  });

  it("contain a tall picture whole, touching the margin top and bottom, centred left and right", async () => {
    const made = await squares(await plantedPhoto(300, 1200, "webp"));
    for (const square of made) {
      const margin = marginOf(square.side);
      const found = await box(square.bytes);
      expect(Math.abs(found.top - margin), `${String(square.side)} top`).toBeLessThanOrEqual(1);
      expect(Math.abs(found.bottom - margin), `${String(square.side)} bottom`).toBeLessThanOrEqual(1);
      // A quarter of the inner square wide, centred: the same space left and right.
      const band = (square.side - (square.side - 2 * margin) / 4) / 2;
      expect(Math.abs(found.left - band), `${String(square.side)} left`).toBeLessThanOrEqual(2);
      expect(Math.abs(found.left - found.right), `${String(square.side)} centred`).toBeLessThanOrEqual(1);
    }
  });

  it("contain a square picture whole, touching the margin on every side", async () => {
    const made = await squares(await plantedPhoto(700, 700, "jpeg"));
    for (const square of made) {
      const margin = marginOf(square.side);
      expect(margin).toBe(square.side / 20);
      for (const [edge, space] of Object.entries(await box(square.bytes)))
        expect(Math.abs(space - margin), `${String(square.side)} ${edge}`).toBeLessThanOrEqual(1);
    }
  });

  it("lay a transparent background on white, and make a checked original's squares", async () => {
    const clear = await plantedPhoto(400, 400, "png", { r: 0, g: 0, b: 0, alpha: 0 });
    const checked = await checkFile(clear, { contentType: "image/png", byteSize: clear.length, minShortSide: 320 });
    if (!checked.ok) throw new Error(`refused: ${checked.rejection}`);
    const [smallest] = await squares(checked.bytes);
    if (!smallest) throw new Error("no square");
    const { at } = await pixels(smallest.bytes);
    expect(white(at(80, 80))).toBe(true);
  });

  it("refuse a file that isn't a picture", async () => {
    await expect(squares(new TextEncoder().encode("not a picture"))).rejects.toThrow();
  });
});
