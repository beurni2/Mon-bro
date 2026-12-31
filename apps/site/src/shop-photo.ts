// A shop's photo in the picture of its link (app/share-image.tsx), and that picture's weight: a photograph drawn into
// next/og's PNG weighs near a megabyte, and a messenger shows nothing above 600 KB.
import sharp from "sharp";

import { PHOTO } from "./share-image.ts";

/** The most a photo may weigh: the small copies weigh a tenth of it. */
const MOST_BYTES = 1_500_000;
const TIMEOUT_MS = 4_000;
/** The most pixels one may have: the server keeps none longer than 4 096 a side. */
const MOST_PIXELS = 4096 * 4096;

/** The photo itself, cut to its place, for the picture to hold: next/og would otherwise fetch it with no limit of time
 * or weight, and draw nothing at all of a file that isn't a photo. Null when it can't be had or read, and the picture
 * is drawn without it. */
export async function photoData(url: string | null, get: typeof fetch = fetch): Promise<string | null> {
  if (url === null) return null;
  try {
    const answer = await get(url, {
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (answer.status !== 200 || answer.headers.get("content-type") !== "image/jpeg" || answer.body === null) {
      await answer.body?.cancel();
      return null;
    }
    const parts: Uint8Array[] = [];
    let weight = 0;
    for await (const part of answer.body) {
      weight += part.length;
      // Leaving the loop drops the rest of the answer.
      if (weight > MOST_BYTES) return null;
      parts.push(part);
    }
    const photo = await sharp(Buffer.concat(parts), { limitInputPixels: MOST_PIXELS })
      .resize(PHOTO)
      .jpeg({ quality: 90 })
      .toBuffer();
    return `data:image/jpeg;base64,${photo.toString("base64")}`;
  } catch {
    return null;
  }
}

/** A picture with a photograph in it, a tenth of its weight. */
export const lighter = (png: ArrayBuffer): Promise<Buffer> =>
  sharp(png).jpeg({ quality: 85, mozjpeg: true }).toBuffer();
