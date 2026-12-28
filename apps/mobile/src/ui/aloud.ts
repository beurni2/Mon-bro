// What a screen reader says of words that hold an amount: « 15 000 F CFA » is read « 15000 francs CFA » (T48; ux §22).
// The components say it by themselves (Txt, Button, Rows, a choice, a field), so no page has to remember it.
import { spokenAmount } from "@monbro/domain/format";

/** An amount as `formatAmount` and `formatAmountShort` write it: groups of three split by U+202F, then U+00A0. A figure
 * somebody typed otherwise (« 12 000 F » with plain spaces) is never read by halves: it stays as they wrote it. */
const WRITTEN = /(?<![\d.,]|\d\s)(\d{1,3}(?:\u202F\d{3})*)\u00A0F(?:\u00A0CFA)?(?![\p{L}\p{N}])/gu;
/** The unit alone, after a field's own figures or in a sentence. */
const UNIT = /\bF[ \u00A0]CFA\b/gu;

export const aloud = (text: string): string =>
  text
    .replace(WRITTEN, (_, figure: string) => spokenAmount(Number(figure.replaceAll("\u202F", ""))))
    .replace(UNIT, "francs CFA");

/** The label of words drawn as they are: their own, only when an amount in them is said another way. */
export function saying(text: string): { accessibilityLabel?: string } {
  const said = aloud(text);
  return said === text ? {} : { accessibilityLabel: said };
}
