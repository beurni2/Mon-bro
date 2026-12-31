// A shop's QR code (the founder's Mes boutiques, §9.3): the address of its public page and nothing else, black on
// white with the quiet margin a camera needs, large enough to print on a wall. Its error correction reads through a
// quarter of the code worn or hidden.
import { create } from "qrcode";
import sharp from "sharp";

/** The code's side, in pixels: 20 cm at 150 dots an inch. */
export const CODE_SIDE = 1200;
/** The white around it, in squares, on each side at least. */
export const CODE_MARGIN = 4;

export const shopAddress = (site: string, publicId: string): string =>
  `${site}/boutique/${encodeURIComponent(publicId)}`;

/** Its squares, and how many pixels a side each takes: a whole number, so that none is wider than another. */
export function codeSquares(site: string, publicId: string) {
  const { size, data } = create(shopAddress(site, publicId), { errorCorrectionLevel: "Q" }).modules;
  return { size, dark: [...data].map(Boolean), pixels: Math.floor(CODE_SIDE / (size + 2 * CODE_MARGIN)) };
}

/** Drawn by sharp, away from the thread that answers everyone: qrcode's own PNG holds it for a tenth of a second and
 * takes some 12 MB each. */
export function shopCode(site: string, publicId: string): Promise<Buffer> {
  const { size, dark, pixels } = codeSquares(site, publicId);
  const around = CODE_SIDE - size * pixels;
  const before = Math.floor(around / 2);
  return sharp(Buffer.from(dark.map((one) => (one ? 0 : 255))), { raw: { width: size, height: size, channels: 1 } })
    .resize(size * pixels, size * pixels, { kernel: "nearest" })
    .extend({ top: before, left: before, bottom: around - before, right: around - before, background: "#ffffff" })
    .toColourspace("b-w")
    .png()
    .toBuffer();
}
