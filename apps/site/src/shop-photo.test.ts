// A shop's photo in the picture of its link (src/shop-photo.ts): asked of Storage alone and with nothing of the
// visitor's (T9, T63), cut to its place, left out whenever it can't be had, and the picture light enough to be shown.
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { PHOTO, SIZE } from "./share-image.ts";
import { lighter, photoData } from "./shop-photo.ts";

const URL_OF_IT = "https://x.example/small.jpg";

/** A plain grey block, and noise that weighs as a crowded photo does: no imagery (T50). */
const block = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#808080" } })
    .jpeg()
    .toBuffer();
const noise = (width: number, height: number) =>
  sharp({
    create: { width, height, channels: 3, background: "#000", noise: { type: "gaussian", mean: 128, sigma: 40 } },
  });

const answering = (
  body: Uint8Array,
  headers: Record<string, string> = { "content-type": "image/jpeg" },
  status = 200,
) => {
  const asked: [string, RequestInit | undefined][] = [];
  const get = ((url: string, init?: RequestInit) => {
    asked.push([url, init]);
    return Promise.resolve(new Response(new Uint8Array(body), { status, headers }));
  }) as typeof fetch;
  return { asked, get };
};

describe("photoData", () => {
  it("holds the photo itself, cut to its place, asked for with nothing of the visitor's", async () => {
    const { asked, get } = answering(await block(640, 480));
    const data = await photoData(URL_OF_IT, get);
    expect(data).toMatch(/^data:image\/jpeg;base64,/u);
    const { width, height } = await sharp(Buffer.from((data ?? "").split(",")[1] ?? "", "base64")).metadata();
    expect({ width, height }).toEqual(PHOTO);
    expect(asked).toHaveLength(1);
    expect(asked[0]?.[0]).toBe(URL_OF_IT);
    expect(asked[0]?.[1]).toMatchObject({ credentials: "omit", redirect: "error" });
    expect(asked[0]?.[1]?.headers).toBeUndefined();
  });

  it("is none without a photo, for a refusal, no answer, another kind of file or one that isn't a photo", async () => {
    expect(await photoData(null, () => Promise.reject(new Error("no call")))).toBeNull();
    const photo = await block(16, 12);
    for (const { get } of [
      answering(photo, { "content-type": "image/svg+xml" }),
      answering(photo, { "content-type": "image/jpeg" }, 404),
      answering(new Uint8Array(0)),
      answering(Buffer.from("not a photo")),
      answering(photo.subarray(0, 200)),
    ]) {
      expect(await photoData(URL_OF_IT, get)).toBeNull();
    }
    expect(await photoData(URL_OF_IT, () => Promise.reject(new TypeError("fetch failed")))).toBeNull();
  });

  it("stops reading one too heavy, whatever weight it said", async () => {
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(stream) {
        sent += 100_000;
        stream.enqueue(new Uint8Array(100_000));
      },
    });
    const get = (() =>
      Promise.resolve(new Response(endless, { headers: { "content-type": "image/jpeg" } }))) as typeof fetch;
    expect(await photoData(URL_OF_IT, get)).toBeNull();
    expect(sent).toBeLessThan(2_000_000);
  });
});

describe("lighter", () => {
  it("keeps the picture's size, at a weight a messenger still shows, with a crowded photo in it", async () => {
    const photo = await noise(PHOTO.width, PHOTO.height).blur(1).png().toBuffer();
    const png = await sharp({ create: { ...SIZE, channels: 3, background: "#fff8ea" } })
      .composite([{ input: photo, left: SIZE.width - PHOTO.width, top: 0 }])
      .png()
      .toBuffer();
    expect(png.length).toBeGreaterThan(600_000);
    const jpeg = await lighter(new Uint8Array(png).buffer);
    const { width, height, format } = await sharp(jpeg).metadata();
    expect({ width, height, format }).toEqual({ ...SIZE, format: "jpeg" });
    expect(jpeg.length).toBeLessThan(300_000);
  });
});
