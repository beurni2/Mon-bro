// W03's share image (src/storefront-image.ts, app/boutique/[public_id]/image/): its words, never a price (T9), the
// shop's photo or its first letter. The photo itself is src/shop-photo.test.ts.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Card, nameSize } from "../app/boutique/[public_id]/image/card.tsx";
import { FONT, PHOTO, SIZE } from "./share-image.ts";
import { storefrontImage } from "./storefront-image.ts";
import { pickedStorefront, type Storefront } from "./storefront.ts";

const EXAMPLES = openapi.paths["/v1/storefronts/{public_id}"].get.responses["200"].content["application/json"].examples;

function shop(more: Partial<Storefront> = {}): Storefront {
  const picked = pickedStorefront(EXAMPLES.with_a_plan.value, null);
  if (picked === null) throw new Error("the contract's example was refused");
  return { ...picked, name: "Boutique A", ...more };
}
const photo = { url: "https://x.example/large.jpg", smallUrl: "https://x.example/small.jpg", width: 1200, height: 900 };

describe("storefrontImage", () => {
  it("says the shop and its place, never a price, a plan or its standing, which change", () => {
    expect(storefrontImage(shop({ photos: [] }))).toEqual({
      name: "Boutique A",
      place: "Gounghin · Ouagadougou",
      line: "Découvre cette boutique sur Mon Bro",
      initial: "B",
      photoUrl: null,
    });
    expect(shop().plans).not.toEqual([]);
    expect(JSON.stringify(storefrontImage(shop()))).not.toMatch(/\d/u);
  });

  it("takes the first photo's small copy, or its large one while there's no other", () => {
    const second = { ...photo, smallUrl: "https://x.example/second.jpg" };
    expect(storefrontImage(shop({ photos: [photo, second] }))?.photoUrl).toBe(photo.smallUrl);
    expect(storefrontImage(shop({ photos: [{ ...photo, smallUrl: null }] }))?.photoUrl).toBe(photo.url);
  });

  it("is none for a shop that welcomes no buyer, or whose name or place it can't write", () => {
    expect(storefrontImage(shop({ standing: "restricted" }))).not.toBeNull();
    expect(storefrontImage(shop({ standing: "closed" }))).toBeNull();
    expect(storefrontImage(shop({ name: "商店" }))).toBeNull();
    expect(storefrontImage(shop({ zone: "商店" }))).toBeNull();
  });
});

describe("a name in the picture", () => {
  it("is as large as its longest word and its length allow", () => {
    expect(nameSize("Debby Shop").fontSize).toBe(76);
    expect(nameSize("TELECOMMUNICATIONS FASO").fontSize).toBe(42);
    expect(nameSize("Établissements Ouédraogo et fils").fontSize).toBe(76);
    expect(nameSize("Alimentation générale du marché de Gounghin").fontSize).toBe(58);
    // The longest a shop may have.
    expect(nameSize("ALIMENTATION GÉNÉRALE ".repeat(4).slice(0, 80))).toEqual({ fontSize: 42, lineClamp: 6 });
  });
});

describe("the picture", () => {
  const require = createRequire(import.meta.url);
  const fonts = ([400, 700] as const).map((weight) => ({
    name: FONT,
    weight,
    style: "normal" as const,
    data: readFileSync(
      require.resolve(`@fontsource/source-sans-3/files/source-sans-3-latin-${String(weight)}-normal.woff`),
    ),
  }));
  afterEach(() => vi.unstubAllGlobals());

  it("is drawn with the photo it holds, or the shop's first letter, asking nobody for anything (T63)", async () => {
    const asked: string[] = [];
    const real = fetch;
    vi.stubGlobal("fetch", (address: string) => {
      // next/og's own layout engine, which it carries with it.
      if (address.startsWith("data:")) return real(address);
      asked.push(address);
      return Promise.reject(new Error("no call"));
    });
    const image = storefrontImage(shop({ photos: [photo] }));
    if (image === null) throw new Error("no image");
    // The panel's own colour under the photo's: a plain block (T50).
    const block = await sharp({ create: { ...PHOTO, channels: 3, background: "#ff0000" } })
      .png()
      .toBuffer();
    const drawn = async (data64: string | null) => {
      const card = Card({ image, photo: data64, wordmark: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" });
      const picture = await new ImageResponse(card, { ...SIZE, fonts }).arrayBuffer();
      const { data, info } = await sharp(picture).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      expect([info.width, info.height]).toEqual([SIZE.width, SIZE.height]);
      const at = (x: number, y: number) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
      return { corner: at(SIZE.width - 4, 4), beside: at(SIZE.width - PHOTO.width - 4, 4) };
    };
    const forest = [0x14, 0x53, 0x3c];
    const cream = [0xfa, 0xf8, 0xf2];
    expect(await drawn(null)).toEqual({ corner: forest, beside: cream });
    expect(await drawn(`data:image/png;base64,${block.toString("base64")}`)).toEqual({
      corner: [255, 0, 0],
      beside: cream,
    });
    expect(asked).toEqual([]);
  });
});
