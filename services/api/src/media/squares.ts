// An approved catalog photograph's public derivatives (ADR-046; cat §4.2; FQ56): four squares, 160,
// 320, 640 and 1200 pixels a side, each the whole picture, never cropped, contained on a neutral
// background with the same margin on every side (a twentieth of the side), written as JPEG with no
// metadata. They're made from the worker's checked original, which is already upright and stripped
// (./check.ts), so nothing here reads its orientation or keeps a block of it; sharp writes none unless
// asked, and none is asked for. A transparent background (PNG or WebP) is laid on the same neutral
// colour first. A picture smaller than a square is enlarged to fill it, so every card's margin is the
// same; the library refuses one under 320 pixels on its shorter side (../catalog-image-jobs.ts).
// Where the picture is in a square is part of the contract (`CatalogImage.width`): a card draws the picture
// without its white from the photograph's shape. So the margin, the fit and the centring change only with it.
//
// The original is at most 4 096 pixels a side (./check.ts `MAX_SIDE`), so one decode costs at most
// 4 096 × 4 096 × 4 bytes, well inside the worker's budget; sharp's time limit stops one that runs on.

import sharp from "sharp";
import { CHECK_SECONDS, MAX_PIXELS } from "./check.ts";

/** The squares' sides, smallest first: the contract's `CatalogImageSize.width`. */
export const SQUARE_SIDES = [160, 320, 640, 1200] as const;
export type SquareSide = (typeof SQUARE_SIDES)[number];

/** The margin on every side, as a share of the square's side. */
export const SQUARE_MARGIN = 0.05;

/** The neutral background: white. */
export const SQUARE_BACKGROUND = { r: 255, g: 255, b: 255, alpha: 1 } as const;

/** The squares' JPEG quality. */
export const SQUARE_QUALITY = 85;

/** The margin on each side of a square of `side` pixels, in whole pixels. */
export function marginOf(side: number): number {
  return Math.round(side * SQUARE_MARGIN);
}

/** The four squares of a checked original, by side, smallest first. */
export async function squares(original: Uint8Array): Promise<{ side: SquareSide; bytes: Uint8Array }[]> {
  const made: { side: SquareSide; bytes: Uint8Array }[] = [];
  for (const side of SQUARE_SIDES) {
    const margin = marginOf(side);
    const inner = side - 2 * margin;
    const data = await sharp(original, { limitInputPixels: MAX_PIXELS, failOn: "error" })
      .timeout({ seconds: CHECK_SECONDS })
      .flatten({ background: SQUARE_BACKGROUND })
      .resize({ width: inner, height: inner, fit: "contain", background: SQUARE_BACKGROUND })
      .extend({ top: margin, bottom: margin, left: margin, right: margin, background: SQUARE_BACKGROUND })
      .jpeg({ quality: SQUARE_QUALITY })
      .toBuffer();
    made.push({ side, bytes: new Uint8Array(data) });
  }
  return made;
}
