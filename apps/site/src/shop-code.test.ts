// A shop's QR code (src/shop-code.ts): the address of its public page and nothing else, as a picture a camera reads
// and a printer prints.
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { CODE_MARGIN, CODE_SIDE, codeSquares, shopAddress, shopCode } from "./shop-code.ts";

const SITE = "https://monbro-site-dev.fly.dev";

describe("shopCode", () => {
  it("holds the shop's public address, its id escaped", () => {
    expect(shopAddress("https://site.example", "bq_Yv-LH_1")).toBe("https://site.example/boutique/bq_Yv-LH_1");
    expect(shopAddress("https://site.example", "a/b?c")).toBe("https://site.example/boutique/a%2Fb%3Fc");
  });

  it("is another for another shop or another site, and light to load", async () => {
    const [one, same, shop, site] = await Promise.all([
      shopCode(SITE, "sf_1"),
      shopCode(SITE, "sf_1"),
      shopCode(SITE, "sf_2"),
      shopCode("https://other.example", "sf_1"),
    ]);
    expect(one.subarray(1, 4).toString()).toBe("PNG");
    expect(one.length).toBeLessThan(30_000);
    expect(same.equals(one)).toBe(true);
    expect(shop.equals(one)).toBe(false);
    expect(site.equals(one)).toBe(false);
  });

  it.each(["sf_1", "x".repeat(64)])(
    "draws every square whole, black on white, within its white margin (%s)",
    async (id) => {
      const { size, dark, pixels } = codeSquares(SITE, id);
      expect(pixels).toBeGreaterThanOrEqual(10);
      const { data, info } = await sharp(await shopCode(SITE, id))
        .toColourspace("b-w")
        .raw()
        .toBuffer({ resolveWithObject: true });
      expect([info.width, info.height, info.channels]).toEqual([CODE_SIDE, CODE_SIDE, 1]);
      const before = Math.floor((CODE_SIDE - size * pixels) / 2);
      expect(before).toBeGreaterThanOrEqual(CODE_MARGIN * pixels);
      let wrong = 0;
      for (let y = 0; y < CODE_SIDE; y += 1) {
        for (let x = 0; x < CODE_SIDE; x += 1) {
          const [column, row] = [Math.floor((x - before) / pixels), Math.floor((y - before) / pixels)];
          const inside = column >= 0 && column < size && row >= 0 && row < size;
          const ink = inside && dark[row * size + column] === true;
          if (data[y * CODE_SIDE + x] !== (ink ? 0 : 255)) wrong += 1;
        }
      }
      expect(wrong).toBe(0);
    },
  );
});
