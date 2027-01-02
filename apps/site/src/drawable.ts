// What a share image can write (app/share-image.tsx), in the brand's own font files.

/** What the brand's three font files write, in both weights: French, and the letters of Burkina Faso's
 * languages but one (ƴ). For any other character next/og would ask Google or a public CDN for a font or a
 * picture (T63), so none is ever given to it (src/plan-image.test.ts draws them all without a call). */
const WRITTEN =
  /[\u0300\u0301\u0303\u0304\u0308\u0020-\u007E\u00A0-\u00A8\u00AA-\u00AD\u00AF-\u0181\u0186\u018A\u018E\u0190\u0196\u01DD\u0250-\u027B\u028B\u1EA0-\u1EF9\u2013\u2014\u2018-\u201A\u201C-\u201E\u2022\u2026\u2032\u2033\u20AC]/u;

/** The words as the image writes them, or null where a letter or a number would be missing: a name is never
 * misspelt. A sign it can't write, such as an emoji, is left out. The figures' narrow space isn't in the font
 * files, whose own plain space is as narrow. */
export function drawable(words: string): string | null {
  const plain = words
    .normalize("NFC")
    .replace(/\u202F/gu, "\u00A0")
    .replace(/[^\S\u00A0]/gu, " ")
    .replace(/\u2011/gu, "-");
  const kept: string[] = [];
  for (const one of plain) {
    if (WRITTEN.test(one)) kept.push(one);
    else if (/[\p{L}\p{N}]/u.test(one)) return null;
  }
  const text = kept.join("").replace(/ {2,}/gu, " ").trim();
  return text === "" ? null : text;
}

/** One of the site's own sentences or amounts, all of which the fonts write. */
export const said = (words: string): string => drawable(words) ?? "";
