// The picture of a shop's link (src/storefront-image.ts), 1 200 by 630, in the founder's share templates' cream and
// forest: the shop's words on the left; on the right its photo, or its name's first letter. next/og lays it out from
// these inline styles alone.
import { tokens } from "@monbro/design-tokens";

import { FONTS, LINE, PHOTO, SIZE, wide } from "../../../../src/share-image.ts";
import type { StorefrontImage } from "../../../../src/storefront-image.ts";

const { forest, cream, ink } = tokens.color;
const MARGIN = 68;
const WORDS = SIZE.width - PHOTO.width - 2 * MARGIN;

/** A name whole, as large as its longest word and its length allow: some two lines of words at the larger sizes, with
 * room for what the ends of its lines waste. The longest a shop may have is 80 characters. A word wider than the line
 * even then goes on to the next. */
export function nameSize(name: string): { readonly fontSize: number; readonly lineClamp: number } {
  const word = Math.max(...name.split(/\s+/u).map(wide));
  const fontSize = [76, 58].find((size) => word * size <= WORDS && wide(name) * size <= WORDS * 2.2);
  return fontSize === undefined ? { fontSize: 42, lineClamp: 6 } : { fontSize, lineClamp: 4 };
}

export function Card({
  image,
  photo,
  wordmark,
}: {
  readonly image: StorefrontImage;
  readonly photo: string | null;
  readonly wordmark: string;
}) {
  return (
    <div style={{ ...SIZE, display: "flex", background: cream, color: ink, fontFamily: FONTS }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: WORDS + 2 * MARGIN,
          padding: `56px ${String(MARGIN)}px`,
        }}
      >
        {/* next/og draws it: no browser ever loads this address. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={wordmark} alt="" width={280} height={56} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "block",
              width: WORDS,
              ...nameSize(image.name),
              fontWeight: 700,
              lineHeight: 1.1,
              wordBreak: "break-word",
            }}
          >
            {image.name}
          </div>
          <div style={{ ...LINE, width: WORDS, marginTop: 14, fontSize: 34 }}>{image.place}</div>
        </div>
        <div style={{ fontSize: 28 }}>{image.line}</div>
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          ...PHOTO,
          background: forest,
          color: cream,
        }}
      >
        {photo === null ? (
          <div style={{ fontSize: 260, fontWeight: 700, lineHeight: 1 }}>{image.initial}</div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" width={PHOTO.width} height={PHOTO.height} />
        )}
      </div>
    </div>
  );
}
