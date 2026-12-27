// W01's share image (spec §21; T7, T9, T16, T28, T44): what a messenger shows with a Plan d'offre's link. Made
// on each request from the page's own read and model, for whoever has the link, and kept by nobody on the way.
// An unknown, a private or a malformed plan has no image, 404 without a word, as one whose names it can't
// write (src/plan-image.ts); an API that doesn't answer, 503.
import { readFile } from "node:fs/promises";

import { ImageResponse } from "next/og";

import { readPlan } from "../../../../src/api.ts";
import { planImage, type PlanImage } from "../../../../src/plan-image.ts";
import { Card, FONT, FONT_MORE, SIZE } from "./card.tsx";

/** The brand's font in its two weights, and its wordmark. Each address is written where it's read, so that the
 * build finds the file and puts it beside the server. */
async function load() {
  const [wordmark, ...files] = await Promise.all([
    readFile(new URL("../../../../public/Mon_Bro_Wordmark_Forest.svg", import.meta.url), "base64"),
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

async function draw(image: PlanImage): Promise<ArrayBuffer> {
  const { wordmark, fonts } = await (loaded ??= load());
  return new ImageResponse(<Card image={image} wordmark={wordmark} />, { ...SIZE, fonts }).arrayBuffer();
}

/** The pictures being drawn or waiting. Several at once would take the memory the site has
 * (infra/site/fly.toml), so each waits its turn, and past this many a messenger is told to come back. */
const MOST = 20;
let waiting = 0;
let before: Promise<unknown> = Promise.resolve();

async function drawInTurn(image: PlanImage): Promise<ArrayBuffer | null> {
  if (waiting >= MOST) return null;
  waiting += 1;
  const turn = before.then(() => draw(image));
  before = turn.catch(() => undefined);
  try {
    return await turn;
  } catch (error) {
    // Its files are read again the next time.
    loaded = undefined;
    console.error("The share image of a Plan d'offre wasn't drawn", error);
    return null;
  } finally {
    waiting -= 1;
  }
}

const nothing = (status: 404 | 503) =>
  new Response(null, {
    status,
    headers: { "Cache-Control": "no-store", ...(status === 503 ? { "Retry-After": "60" } : {}) },
  });

export async function GET(_request: Request, { params }: { readonly params: Promise<{ public_id: string }> }) {
  const read = await readPlan((await params).public_id);
  if (read.kind !== "ok") return nothing(read.kind === "missing" ? 404 : 503);
  const image = planImage(read.value);
  if (image === null) return nothing(404);
  const picture = await drawInTurn(image);
  if (picture === null) return nothing(503);
  return new Response(picture, { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
}
