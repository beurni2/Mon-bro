// The worker's check of a file (T14): metadata gone, upright, the declared type and size, a PDF kept.
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { checkFile, MAX_SIDE, sniff } from "./media.ts";
import { plainPng, PLANTED_PDF as PDF, plantedJpeg, plantedPng } from "./media-testing.ts";

const contains = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(text);

describe("the worker's check of a file (T14)", () => {
  it("knows the three types by their first bytes", async () => {
    expect(sniff(await plantedJpeg())).toBe("image/jpeg");
    expect(sniff(await plantedPng())).toBe("image/png");
    expect(sniff(PDF)).toBe("application/pdf");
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
});
