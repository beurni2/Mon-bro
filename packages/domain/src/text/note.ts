// What someone wrote for others to read, kept as written but for what would only disguise it or stretch the page
// (ADR-092; T52): the line breaks of any system are one kind; control characters, those that show nothing or turn
// the reading direction, and letters drawn blank are gone; more than two marks on a letter are two; several empty
// lines are one. A family of emoji joined by an unseen character becomes its members side by side.

/** Line breaks as other systems and pages write them. */
const BREAKS = /\r\n?|[\v\f\u0085\u2028\u2029]/gu;
/** Controls but for the line break, characters that show nothing (direction marks among them), private ones, halves of a pair, and the fillers that are drawn blank. */
const UNSEEN = /(?!\n)[\p{Cc}\p{Cf}\p{Co}\p{Cs}\u115F\u1160\u2800\u3164\uFFA0]/gu;
const STACKED = /(\p{M}{2})\p{M}+/gu;

/** `text` as others read it. Empty when it held nothing to read. */
export function tidyNote(text: string): string {
  return text
    .replace(BREAKS, "\n")
    .replace(/\t/gu, " ")
    .replace(UNSEEN, "")
    .normalize("NFC")
    .replace(STACKED, "$1")
    .replace(/[^\S\n]+\n/gu, "\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}
