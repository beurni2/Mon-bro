// Planted files for the worker's tests (T14; docs/plans/stage-1-uploads.md section 2): images that
// carry a camera, an author, a location and XMP, each a text the tests look for in the checked copy;
// a PDF; and the metadata `sharp` reads back from a file. Exported only through `@monbro/api/testing`.
import sharp from "sharp";

/** The planted texts: none may survive the check of an image. */
export const PLANTED_TEXTS = ["PlantedCamera", "PlantedCopyright", "PlantedXmpAuthor", "PlantedPngCamera"] as const;

const XMP =
  '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
  '<rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>PlantedXmpAuthor</dc:creator>' +
  "</rdf:Description></rdf:RDF></x:xmpmeta>";

/** A 40-by-20 JPEG with a camera, an author, a location, XMP, and EXIF orientation 6 (turn 90° to view). */
export async function plantedJpeg(): Promise<Uint8Array> {
  const data = await sharp({ create: { width: 40, height: 20, channels: 3, background: { r: 200, g: 50, b: 50 } } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .withExif({
      IFD0: { Make: "PlantedCamera", Copyright: "PlantedCopyright" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 22/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "1/1 31/1 0/1" },
    })
    .withXmp(XMP)
    .toBuffer();
  return new Uint8Array(data);
}

/**
 * A `width` by `height` photograph as `format`, one colour (`background`), with a camera, an author, a
 * location and XMP: a catalog photograph as Studio might upload it (ADR-046).
 */
export async function plantedPhoto(
  width: number,
  height: number,
  format: "jpeg" | "png" | "webp",
  background: { r: number; g: number; b: number; alpha?: number } = { r: 30, g: 120, b: 60 },
): Promise<Uint8Array> {
  const made = sharp({ create: { width, height, channels: 4, background: { alpha: 1, ...background } } });
  const typed = format === "jpeg" ? made.jpeg() : format === "png" ? made.png() : made.webp({ lossless: true });
  const data = await typed
    .withExif({
      IFD0: { Make: "PlantedCamera", Copyright: "PlantedCopyright" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 22/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "1/1 31/1 0/1" },
    })
    .withXmp(XMP)
    .toBuffer();
  return new Uint8Array(data);
}

/** A PNG with a camera in its EXIF. */
export async function plantedPng(width = 10, height = 10): Promise<Uint8Array> {
  const data = await sharp({ create: { width, height, channels: 4, background: "#00ff00" } })
    .png()
    .withMetadata({})
    .withExif({ IFD0: { Make: "PlantedPngCamera" } })
    .toBuffer();
  return new Uint8Array(data);
}

/** A small whole PDF, with an author of its own (a PDF is kept as it came). */
export const PLANTED_PDF = new TextEncoder().encode(
  "%PDF-1.7\n1 0 obj << /Author (Planted) >> endobj\ntrailer << >>\n%%EOF\n",
);

/** An image of `width` by `height` pixels of one colour: small to send, many pixels to decode. */
export async function plainPng(width: number, height: number): Promise<Uint8Array> {
  return new Uint8Array(
    await sharp({ create: { width, height, channels: 3, background: "#ffffff" } })
      .png()
      .toBuffer(),
  );
}

/** What `sharp` reads back from a file: its format, size, and whether any metadata block is left. */
export async function imageFacts(bytes: Uint8Array): Promise<{
  format: string | undefined;
  width: number | undefined;
  height: number | undefined;
  exif: boolean;
  xmp: boolean;
  icc: boolean;
  iptc: boolean;
  orientation: number | undefined;
}> {
  const metadata = await sharp(bytes).metadata();
  return {
    format: metadata.format,
    width: metadata.width,
    height: metadata.height,
    exif: metadata.exif !== undefined,
    xmp: metadata.xmp !== undefined,
    icc: metadata.icc !== undefined,
    iptc: metadata.iptc !== undefined,
    orientation: metadata.orientation,
  };
}
