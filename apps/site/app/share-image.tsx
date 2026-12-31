// The pictures a messenger shows with a link (spec §21): 1 200 by 630 in the brand's font, drawn on each request for
// whoever has the link and kept by nobody on the way. The plan's and the shop's are laid out by their own card.tsx.
import { readFile } from "node:fs/promises";

import { ImageResponse } from "next/og";
import type { ReactElement } from "react";

import { FONT, FONT_MORE, SIZE } from "../src/share-image.ts";
import { lighter, photoData } from "../src/shop-photo.ts";
import { nothing } from "./nothing.ts";

/** The brand's font in its two weights, and its wordmark. Each address is written where it's read, so that the
 * build finds the file and puts it beside the server. */
async function load() {
  const [wordmark, ...files] = await Promise.all([
    readFile(new URL("../public/Mon_Bro_Wordmark_Forest.svg", import.meta.url), "base64"),
    readFile(new URL("@fontsource/source-sans-3/files/source-sans-3-latin-400-normal.woff", import.meta.url)),
    readFile(new URL("@fontsource/source-sans-3/files/source-sans-3-latin-700-normal.woff", import.meta.url)),
    readFile(new URL("@fontsource/source-sans-3/files/source-sans-3-latin-ext-400-normal.woff", import.meta.url)),
    readFile(new URL("@fontsource/source-sans-3/files/source-sans-3-latin-ext-700-normal.woff", import.meta.url)),
    readFile(new URL("@fontsource/source-sans-3/files/source-sans-3-vietnamese-400-normal.woff", import.meta.url)),
    readFile(new URL("@fontsource/source-sans-3/files/source-sans-3-vietnamese-700-normal.woff", import.meta.url)),
  ]);
  const [regular, bold, regularExt, boldExt, regularAccents, boldAccents] = files;
  const [ext, accents] = FONT_MORE;
  const both = (name: string, light: Buffer, heavy: Buffer) => [
    { name, weight: 400 as const, style: "normal" as const, data: light },
    { name, weight: 700 as const, style: "normal" as const, data: heavy },
  ];
  return {
    fonts: [
      ...both(FONT, regular, bold),
      ...both(ext, regularExt, boldExt),
      ...both(accents, regularAccents, boldAccents),
    ],
    wordmark: `data:image/svg+xml;base64,${wordmark}`,
  };
}
let loaded: ReturnType<typeof load> | undefined;

type Card = (wordmark: string, photo: string | null) => ReactElement;
interface Picture {
  readonly type: "image/png" | "image/jpeg";
  readonly bytes: BodyInit;
}

async function draw(card: Card, photo: string | null): Promise<Picture> {
  const { wordmark, fonts } = await (loaded ??= load());
  const png = await new ImageResponse(card(wordmark, photo), { ...SIZE, fonts }).arrayBuffer();
  if (photo === null) return { type: "image/png", bytes: png };
  return { type: "image/jpeg", bytes: new Uint8Array(await lighter(png)) };
}

/** The pictures being drawn or waiting. Several at once would take the memory the site has
 * (infra/site/fly.toml), so each waits its turn, and past this many a messenger is told to come back. */
const MOST = 20;
let waiting = 0;
let before: Promise<unknown> = Promise.resolve();

async function drawInTurn(card: Card, photoUrl: string | null): Promise<Picture | null> {
  if (waiting >= MOST) return null;
  waiting += 1;
  try {
    // Before its turn, which a photo slow to come would take from the others.
    const photo = await photoData(photoUrl);
    const turn = before.then(() => draw(card, photo));
    before = turn.catch(() => undefined);
    return await turn;
  } catch (error) {
    // Its files are read again the next time.
    loaded = undefined;
    console.error("A share image wasn't drawn", error);
    return null;
  } finally {
    waiting -= 1;
  }
}

/** The picture, with a shop's photo in it where there's one, or why there is none, for this request alone. */
export async function shareImage(card: Card, photoUrl: string | null = null): Promise<Response> {
  const picture = await drawInTurn(card, photoUrl);
  if (picture === null) return nothing(503);
  return new Response(picture.bytes, { headers: { "Content-Type": picture.type, "Cache-Control": "no-store" } });
}
