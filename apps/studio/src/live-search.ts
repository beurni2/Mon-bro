// A search that answers while its words are typed (ADR-081; studio §14.3): what its form asks for, as an
// address's query. src/live-search.test.ts tests it.

/** How long the words rest before a list is asked for again. */
export const PAUSE_MS = 300;
/** The same for a search the API counts (T13: 20 accounts, 60 payments in 10 minutes): long enough that
 * a number typed without stopping is one search. */
export const COUNTED_PAUSE_MS = 1000;

/** What a form's fields ask, as the address says it: each field in the form's order, its words apart by
 * one space, none that is empty. The server says the same of the fields it draws, so a form knows its
 * own answer from another's. */
export function askedBy(fields: Iterable<readonly [string, FormDataEntryValue]>): string {
  const query = new URLSearchParams();
  for (const [name, value] of fields) {
    if (typeof value !== "string") continue;
    const words = value.replace(/\s+/gu, " ").trim();
    if (words !== "") query.append(name, words);
  }
  return query.toString();
}

/** What a form asked for that the page doesn't show yet, once it shows `shown`: what was asked after it;
 * or null when the form never asked for it, and a link or Back did. */
export function stillAsked(asked: readonly string[], shown: string): readonly string[] | null {
  const at = asked.lastIndexOf(shown);
  return at === -1 ? null : asked.slice(at + 1);
}
