// The worker's check of an uploaded file (T14; ADR-010; docs/plans/stage-1-uploads.md section 1):
// its size is the one declared, its first bytes are the declared type's, and an image is decoded and
// written again by sharp (libvips), turned upright and stripped of every metadata block, so the copy
// anyone else reads holds no location, no camera, no author and nothing else but the pixels.
//
// sharp writes no metadata unless asked (`keepMetadata`, `withMetadata`, `keepExif`, `keepIccProfile`
// are never called here), and decoding refuses a file that only looks like an image. A PDF is kept as
// it came (FQ37): T14 strips images, and a verification document stays private, read only through
// Studio's short-lived URLs. A catalog photograph (ADR-046, cat §4.2) may also be WebP, kept as WebP,
// and is refused as `dimensions` when its checked copy's shorter side is under `minShortSide`.
//
// The worker's Machine has 512 MB, and a small file can ask for far more: a 1 MB progressive JPEG of
// 7 000 by 7 000 pixels in CMYK took 592 MB to check, measured. So the header is read first, and an
// image whose decoded pixels would pass a budget is refused before any is decoded: a progressive JPEG
// or an interlaced PNG is decoded whole, so it gets the smaller budget; a plain one is read in strips,
// except to turn it upright. Measured with sharp 0.35.6 on Node 26, the whole process (about 100 MB
// alone), for crafted files just inside each budget and turned upright: 274 MB at most (a plain
// 16-bit PNG), 248 MB for a progressive or interlaced one. sharp's own time limit stops a check that
// runs on; a check that kills the worker anyway is tried at most MAX_CRASHES times in all
// (../upload-check.ts).

import sharp, { type OutputInfo } from "sharp";
import { PRIVATE_BUCKET } from "../storage/buckets.ts";

/** The longest side of a checked image, in pixels: enough to read a document, small enough to send. */
export const MAX_SIDE = 4096;
/** The most pixels an image may have, whatever its depth. */
export const MAX_PIXELS = 50_000_000;
/** The most bytes a plain (sequential) image's pixels may take, decoded. */
export const MAX_DECODED_BYTES = 200_000_000;
/**
 * The most bytes a progressive JPEG's, an interlaced PNG's or a WebP's pixels may take, decoded: each is
 * decoded whole (libwebp decodes a whole frame at once).
 */
export const MAX_DECODED_BYTES_PROGRESSIVE = 80_000_000;
/** sharp's time limit on one check, in seconds. */
export const CHECK_SECONDS = 30;

/** Bytes per sample, by libvips' names for a pixel's format. */
const SAMPLE_BYTES: Readonly<Record<string, number>> = {
  uchar: 1,
  char: 1,
  ushort: 2,
  short: 2,
  uint: 4,
  int: 4,
  float: 4,
  complex: 8,
  double: 8,
  dpcomplex: 16,
};

/** The bytes the image's pixels would take, decoded, from its header alone. */
export function decodedBytes(header: { width: number; height: number; channels: number; depth: string }): number {
  return header.width * header.height * header.channels * (SAMPLE_BYTES[header.depth] ?? 16);
}

// One image at a time, nothing cached between files: the worker opens one file at a time (../jobs.ts FILES) on a small
// Machine, and a cached decode would outlive the job that made it.
sharp.cache(false);
sharp.concurrency(1);

export type DeclaredType = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

/** Why a file is refused: the contract's `UploadRejection` and `StudioCatalogImage.refusal`. */
export type Rejection = "type" | "size" | "unreadable" | "dimensions";

export type Checked =
  | {
      readonly ok: true;
      readonly bytes: Uint8Array;
      /** An image's pixels; none for a PDF. */
      readonly width?: number;
      readonly height?: number;
    }
  | { readonly ok: false; readonly rejection: Rejection };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** The type the file's first bytes say it is, of the four accepted. */
export function sniff(bytes: Uint8Array): DeclaredType | undefined {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return "image/png";
  // RIFF, the chunk's size, then WEBP (Google's WebP container).
  if (
    bytes.length >= 12 &&
    new TextDecoder("latin1").decode(bytes.subarray(0, 4)) === "RIFF" &&
    new TextDecoder("latin1").decode(bytes.subarray(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  if (bytes.length >= 5 && new TextDecoder("latin1").decode(bytes.subarray(0, 5)) === "%PDF-") return "application/pdf";
  return undefined;
}

/** A PDF ends with `%%EOF`, perhaps followed by line ends, in its last kilobyte; one cut short doesn't. */
function pdfComplete(bytes: Uint8Array): boolean {
  return new TextDecoder("latin1").decode(bytes.subarray(Math.max(0, bytes.length - 1024))).includes("%%EOF");
}

/**
 * The file as the worker keeps it, or why it's refused. `minShortSide`, for a catalog photograph: the
 * fewest pixels its checked copy's shorter side may have.
 */
export async function checkFile(
  bytes: Uint8Array,
  declared: { readonly contentType: DeclaredType; readonly byteSize: number; readonly minShortSide?: number },
): Promise<Checked> {
  if (bytes.length !== declared.byteSize) return { ok: false, rejection: "size" };
  if (sniff(bytes) !== declared.contentType) return { ok: false, rejection: "type" };
  if (declared.contentType === "application/pdf") {
    return pdfComplete(bytes) ? { ok: true, bytes } : { ok: false, rejection: "unreadable" };
  }
  const options = { limitInputPixels: MAX_PIXELS, failOn: "error", sequentialRead: true } as const;
  let written: { data: Buffer; info: OutputInfo };
  try {
    // The header alone first: what decoding would cost.
    const header = await sharp(bytes, options).metadata();
    const budget = header.isProgressive || header.format === "webp" ? MAX_DECODED_BYTES_PROGRESSIVE : MAX_DECODED_BYTES;
    if (decodedBytes(header) > budget) return { ok: false, rejection: "unreadable" };
    const image = sharp(bytes, options)
      .timeout({ seconds: CHECK_SECONDS })
      // Upright from its EXIF orientation, before that orientation is dropped with the rest.
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true });
    const encoded =
      declared.contentType === "image/jpeg"
        ? image.jpeg({ quality: 85 })
        : declared.contentType === "image/webp"
          ? image.webp({ quality: 85 })
          : image.png({ compressionLevel: 9 });
    written = await encoded.toBuffer({ resolveWithObject: true });
  } catch {
    // A file that won't decode, has more pixels than MAX_PIXELS, or took longer than CHECK_SECONDS.
    // sharp's message can quote the file's own text, so it isn't kept.
    return { ok: false, rejection: "unreadable" };
  }
  if (written.data.length > PRIVATE_BUCKET.fileSizeLimit) return { ok: false, rejection: "size" };
  if (
    declared.minShortSide !== undefined &&
    Math.min(written.info.width, written.info.height) < declared.minShortSide
  ) {
    return { ok: false, rejection: "dimensions" };
  }
  return { ok: true, bytes: new Uint8Array(written.data), width: written.info.width, height: written.info.height };
}
