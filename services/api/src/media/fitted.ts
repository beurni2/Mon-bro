// A storefront's photo, public (ADR-010, ADR-056; spec §18; ux W03, B31): one JPEG of the whole
// picture, never cropped, its longer side at most FITTED_SIDE pixels and never enlarged, laid on white
// (a PNG's transparency), with no metadata. It's made from the worker's checked copy, which is already
// upright and stripped (./check.ts), so nothing here reads its orientation or keeps a block of it; sharp
// writes none unless asked, and none is asked for. The contract's StorefrontPhoto gives its size.
//
// The checked copy is at most 4 096 pixels a side (./check.ts `MAX_SIDE`), so one decode stays inside
// the worker's budget; sharp's time limit stops one that runs on.

import sharp from "sharp";
import { CHECK_SECONDS, MAX_PIXELS } from "./check.ts";
import { SQUARE_BACKGROUND, SQUARE_QUALITY } from "./squares.ts";

/** The longest side of a storefront photo's public copy, in pixels: the catalog's largest square's. */
export const FITTED_SIDE = 1200;

/** A public copy's bytes, with its size. */
export interface Fitted {
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
}

/** The public copy of a checked photo, with its size. */
export async function fitted(original: Uint8Array): Promise<Fitted> {
  const { data, info } = await sharp(original, { limitInputPixels: MAX_PIXELS, failOn: "error" })
    .timeout({ seconds: CHECK_SECONDS })
    .flatten({ background: SQUARE_BACKGROUND })
    .resize({ width: FITTED_SIDE, height: FITTED_SIDE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: SQUARE_QUALITY })
    .toBuffer({ resolveWithObject: true });
  return { bytes: new Uint8Array(data), width: info.width, height: info.height };
}
