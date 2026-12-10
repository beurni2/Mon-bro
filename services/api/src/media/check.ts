// The worker's check of an uploaded file (T14; ADR-010; docs/plans/stage-1-uploads.md section 1):
// its size is the one declared, its first bytes are the declared type's, and an image is decoded and
// written again by sharp (libvips), turned upright and stripped of every metadata block, so the copy
// anyone else reads holds no location, no camera, no author and nothing else but the pixels.
//
// sharp writes no metadata unless asked (`keepMetadata`, `withMetadata`, `keepExif`, `keepIccProfile`
// are never called here), and decoding refuses a file that only looks like an image. A PDF is kept as
// it came: T14 strips images, and a verification document stays private, read only through Studio's
// short-lived URLs.

import sharp, { type OutputInfo } from "sharp";
import { PRIVATE_BUCKET } from "../storage/buckets.ts";

/** The longest side of a checked image, in pixels: enough to read a document, small enough to send. */
export const MAX_SIDE = 4096;
/** The most pixels decoded: about 200 MB of memory, on the worker's 512 MB Machine. */
export const MAX_PIXELS = 50_000_000;

// One image at a time, nothing cached between files: the worker runs one job at a time on a small
// Machine, and a cached decode would outlive the job that made it.
sharp.cache(false);
sharp.concurrency(1);

export type DeclaredType = "image/jpeg" | "image/png" | "application/pdf";

export type Checked =
  | {
      readonly ok: true;
      readonly bytes: Uint8Array;
      /** An image's pixels; none for a PDF. */
      readonly width?: number;
      readonly height?: number;
    }
  | { readonly ok: false; readonly rejection: "type" | "size" | "unreadable" };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** The type the file's first bytes say it is, of the three accepted. */
export function sniff(bytes: Uint8Array): DeclaredType | undefined {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return "image/png";
  if (bytes.length >= 5 && new TextDecoder("latin1").decode(bytes.subarray(0, 5)) === "%PDF-") return "application/pdf";
  return undefined;
}

/** A PDF ends with `%%EOF`, perhaps followed by line ends, in its last kilobyte; one cut short doesn't. */
function pdfComplete(bytes: Uint8Array): boolean {
  return new TextDecoder("latin1").decode(bytes.subarray(Math.max(0, bytes.length - 1024))).includes("%%EOF");
}

/** The file as the worker keeps it, or why it's refused. */
export async function checkFile(
  bytes: Uint8Array,
  declared: { readonly contentType: DeclaredType; readonly byteSize: number },
): Promise<Checked> {
  if (bytes.length !== declared.byteSize) return { ok: false, rejection: "size" };
  if (sniff(bytes) !== declared.contentType) return { ok: false, rejection: "type" };
  if (declared.contentType === "application/pdf") {
    return pdfComplete(bytes) ? { ok: true, bytes } : { ok: false, rejection: "unreadable" };
  }
  let written: { data: Buffer; info: OutputInfo };
  try {
    const image = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: "error", sequentialRead: true })
      // Upright from its EXIF orientation, before that orientation is dropped with the rest.
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true });
    const encoded =
      declared.contentType === "image/jpeg" ? image.jpeg({ quality: 85 }) : image.png({ compressionLevel: 9 });
    written = await encoded.toBuffer({ resolveWithObject: true });
  } catch {
    // A file that won't decode, or has more pixels than MAX_PIXELS. sharp's message can quote the
    // file's own text, so it isn't kept.
    return { ok: false, rejection: "unreadable" };
  }
  if (written.data.length > PRIVATE_BUCKET.fileSizeLimit) return { ok: false, rejection: "size" };
  return { ok: true, bytes: new Uint8Array(written.data), width: written.info.width, height: written.info.height };
}
