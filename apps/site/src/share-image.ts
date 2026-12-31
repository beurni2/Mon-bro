// What every share image is made of (app/share-image.tsx draws them), apart from what draws them, so that a page can
// say an image's size without loading that.
import type { CSSProperties } from "react";

export const SIZE = { width: 1200, height: 630 } as const;
/** A shop's photo in it, over its whole height. */
export const PHOTO = { width: 480, height: SIZE.height } as const;
export const FONT = "Source Sans 3";
/** The same font's other letters, each group a file apart. */
export const FONT_MORE = ["Source Sans 3 Ext", "Source Sans 3 Accents"] as const;
export const FONTS = [FONT, ...FONT_MORE].join(", ");

/** Roughly how wide a name is at a size of one: a capital or a figure takes more than a small letter. */
export const wide = (name: string): number => name.length * 0.5 + (name.match(/[\p{Lu}\p{N}]/gu)?.length ?? 0) * 0.12;

/** One line, cut with "…" where it's longer than its place. */
export const LINE: CSSProperties = {
  display: "block",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};
