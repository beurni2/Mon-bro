// The worker's check of a file (T14): metadata gone, upright, the declared type and size, a PDF kept.
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { checkFile, decodedBytes, MAX_DECODED_BYTES, MAX_DECODED_BYTES_PROGRESSIVE, MAX_SIDE, sniff } from "./check.ts";
import { plainPng, PLANTED_PDF as PDF, plantedJpeg, plantedPhoto, plantedPng } from "./testing.ts";

const contains = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(text);

describe("the worker's check of a file (T14)", () => {
  it("knows the four types by their first bytes", async () => {
    expect(sniff(await plantedJpeg())).toBe("image/jpeg");
    expect(sniff(await plantedPng())).toBe("image/png");
    expect(sniff(await plantedPhoto(10, 10, "webp"))).toBe("image/webp");
    expect(sniff(PDF)).toBe("application/pdf");
    // RIFF alone is any of several containers (a WAV, an AVI).
    expect(sniff(new TextEncoder().encode("RIFF\u0000\u0000\u0000\u0000WAVEfmt "))).toBeUndefined();
    expect(sniff(new TextEncoder().encode("GIF89a"))).toBeUndefined();
    expect(sniff(new Uint8Array())).toBeUndefined();
  });

  it("writes a JPEG again without its camera, location, author or XMP, turned upright", async () => {
    const planted = await plantedJpeg();
    for (const text of ["PlantedCamera", "PlantedCopyright", "PlantedXmpAuthor"])
      expect(contains(planted, text)).toBe(true);
    const checked = await checkFile(planted, { contentType: "image/jpeg", byteSize: planted.length });
    if (!checked.ok) throw new Error(`refused: ${checked.rejection}`);
    for (const text of ["PlantedCamera", "PlantedCopyright", "PlantedXmpAuthor", "Exif", "http://ns.adobe.com"]) {
      expect(contains(checked.bytes, text), text).toBe(false);
    }
    const metadata = await sharp(checked.bytes).metadata();
    expect(metadata.format).toBe("jpeg");
    expect(metadata.exif).toBeUndefined();
    expect(metadata.xmp).toBeUndefined();
    expect(metadata.icc).toBeUndefined();
    expect(metadata.orientation).toBeUndefined();
    // Orientation 6 turns the 40-by-20 picture to 20 by 40.
    expect([checked.width, checked.height, metadata.width, metadata.height]).toEqual([20, 40, 20, 40]);
  });

  it("writes a PNG again as a PNG, without its EXIF", async () => {
    const planted = await plantedPng();
    expect(contains(planted, "PlantedPngCamera")).toBe(true);
    const checked = await checkFile(planted, { contentType: "image/png", byteSize: planted.length });
    if (!checked.ok) throw new Error(`refused: ${checked.rejection}`);
    expect(contains(checked.bytes, "PlantedPngCamera")).toBe(false);
    const metadata = await sharp(checked.bytes).metadata();
    expect(metadata.format).toBe("png");
    expect(metadata.exif).toBeUndefined();
  });

  it("writes a catalog photograph's WebP again as WebP, without its camera, location, author or XMP", async () => {
    const planted = await plantedPhoto(400, 320, "webp");
    for (const text of ["PlantedCamera", "PlantedCopyright", "PlantedXmpAuthor"]) {
      expect(contains(planted, text), text).toBe(true);
    }
    const checked = await checkFile(planted, {
      contentType: "image/webp",
      byteSize: planted.length,
      minShortSide: 320,
    });
    if (!checked.ok) throw new Error(`refused: ${checked.rejection}`);
    for (const text of ["PlantedCamera", "PlantedCopyright", "PlantedXmpAuthor", "Exif", "http://ns.adobe.com"]) {
      expect(contains(checked.bytes, text), text).toBe(false);
    }
    const metadata = await sharp(checked.bytes).metadata();
    expect([metadata.format, metadata.exif, metadata.xmp, checked.width, checked.height]).toEqual([
      "webp",
      undefined,
      undefined,
      400,
      320,
    ]);
    // Declared as another type, it's refused as that type's.
    expect(await checkFile(planted, { contentType: "image/jpeg", byteSize: planted.length })).toEqual({
      ok: false,
      rejection: "type",
    });
  });

  it("refuses a catalog photograph whose checked shorter side is under its minimum, as dimensions", async () => {
    for (const [width, height, format] of [
      [1000, 319, "jpeg"],
      [319, 1000, "png"],
      [300, 300, "webp"],
    ] as const) {
      const planted = await plantedPhoto(width, height, format);
      const declared = { contentType: `image/${format}` as const, byteSize: planted.length };
      expect(
        await checkFile(planted, { ...declared, minShortSide: 320 }),
        `${String(width)}×${String(height)}`,
      ).toEqual({
        ok: false,
        rejection: "dimensions",
      });
      // Any other upload has no minimum.
      expect((await checkFile(planted, declared)).ok).toBe(true);
    }
    // Counted on the checked copy: inside 4 096 pixels, a 9 000-by-600 picture's shorter side is 273.
    const wide = await plantedPhoto(9000, 600, "png");
    expect(await checkFile(wide, { contentType: "image/png", byteSize: wide.length, minShortSide: 320 })).toEqual({
      ok: false,
      rejection: "dimensions",
    });
    const square = await plantedPhoto(320, 320, "jpeg");
    const kept = await checkFile(square, { contentType: "image/jpeg", byteSize: square.length, minShortSide: 320 });
    expect(kept.ok && [kept.width, kept.height]).toEqual([320, 320]);
  });

  it("brings a large image inside 4 096 pixels on its longer side", async () => {
    const planted = await plantedPng(5000, 100);
    const checked = await checkFile(planted, { contentType: "image/png", byteSize: planted.length });
    if (!checked.ok) throw new Error(`refused: ${checked.rejection}`);
    expect([checked.width, checked.height]).toEqual([MAX_SIDE, 82]);
  });

  it("keeps a whole PDF as it came", async () => {
    const checked = await checkFile(PDF, { contentType: "application/pdf", byteSize: PDF.length });
    expect(checked).toEqual({ ok: true, bytes: PDF });
  });

  it("refuses another size, another type, a cut file, and too many pixels", async () => {
    const jpeg = await plantedJpeg();
    const png = await plantedPng();
    expect(await checkFile(jpeg, { contentType: "image/jpeg", byteSize: jpeg.length + 1 })).toEqual({
      ok: false,
      rejection: "size",
    });
    expect(await checkFile(png, { contentType: "image/jpeg", byteSize: png.length })).toEqual({
      ok: false,
      rejection: "type",
    });
    expect(await checkFile(PDF, { contentType: "image/png", byteSize: PDF.length })).toEqual({
      ok: false,
      rejection: "type",
    });
    const cut = jpeg.subarray(0, Math.floor(jpeg.length / 2));
    expect(await checkFile(cut, { contentType: "image/jpeg", byteSize: cut.length })).toEqual({
      ok: false,
      rejection: "unreadable",
    });
    const cutPdf = PDF.subarray(0, 20);
    expect(await checkFile(cutPdf, { contentType: "application/pdf", byteSize: cutPdf.length })).toEqual({
      ok: false,
      rejection: "unreadable",
    });
    // A 8 000-by-8 000 PNG of one colour is small to send and 64 megapixels to decode.
    const huge = await plainPng(8000, 8000);
    expect(await checkFile(huge, { contentType: "image/png", byteSize: huge.length })).toEqual({
      ok: false,
      rejection: "unreadable",
    });
  });

  it("counts what an image's pixels take decoded, by its header: size, bands and depth", () => {
    expect(decodedBytes({ width: 7000, height: 7000, channels: 4, depth: "uchar" })).toBe(196_000_000);
    expect(decodedBytes({ width: 5000, height: 5000, channels: 4, depth: "ushort" })).toBe(MAX_DECODED_BYTES);
    expect(decodedBytes({ width: 10, height: 10, channels: 3, depth: "float" })).toBe(1200);
    // A format it doesn't know counts as the widest.
    expect(decodedBytes({ width: 10, height: 10, channels: 1, depth: "unknown" })).toBe(1600);
  });

  // This test encodes pictures of 5 200 by 5 200 and 4 500 by 4 500 with sharp before it checks them, which took
  // over Vitest's default 5 seconds on a busy runner (`ci` on `main` at c3c7022, run 49055978433). Its limit, below,
  // is the harness's time to make the files, not a budget of the check: what the check refuses is asserted.
  it("refuses, before decoding, a progressive image or a WebP past its smaller budget, which a plain one passes", async () => {
    // 5 200 by 5 200 in RGB: 81 120 000 bytes decoded, past the progressive budget, inside the plain one.
    const side = 5200;
    expect(side * side * 3).toBeGreaterThan(MAX_DECODED_BYTES_PROGRESSIVE);
    const picture = () => sharp({ create: { width: side, height: side, channels: 3, background: "#204020" } });
    const progressive = new Uint8Array(await picture().jpeg({ progressive: true }).toBuffer());
    const plain = new Uint8Array(await picture().jpeg().toBuffer());
    expect(await checkFile(progressive, { contentType: "image/jpeg", byteSize: progressive.length })).toEqual({
      ok: false,
      rejection: "unreadable",
    });
    const kept = await checkFile(plain, { contentType: "image/jpeg", byteSize: plain.length });
    expect(kept.ok && [kept.width, kept.height]).toEqual([MAX_SIDE, MAX_SIDE]);
    // An interlaced PNG is decoded whole too: 4 500 by 4 500 in RGBA, 81 000 000 bytes.
    const interlaced = new Uint8Array(
      await sharp({ create: { width: 4500, height: 4500, channels: 4, background: "#204020" } })
        .png({ progressive: true })
        .toBuffer(),
    );
    expect(await checkFile(interlaced, { contentType: "image/png", byteSize: interlaced.length })).toEqual({
      ok: false,
      rejection: "unreadable",
    });
    // A WebP too, which libwebp decodes whole: the same 5 200 by 5 200 in RGB, in a file of a few
    // kilobytes.
    const webp = new Uint8Array(await picture().webp({ lossless: true, effort: 0 }).toBuffer());
    expect(await checkFile(webp, { contentType: "image/webp", byteSize: webp.length })).toEqual({
      ok: false,
      rejection: "unreadable",
    });
  }, 60_000);
});
