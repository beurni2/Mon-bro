// A request's short reference (FQ48: « P3VN-8JRC », drawn by the server at publication), as a screen
// shows it and as a screen reader says it. The buyer and the shop say it to each other; it opens
// nothing (T7) and names no one (T8).

/** As shown: a word joiner (U+2060, no width, no glyph) on each side of the hyphen, so a line never
 * breaks inside the reference, at 200 % text or 320 points (a hyphen followed by a letter allows a
 * break otherwise). */
export function shownReference(reference: string): string {
  return reference.replace("-", "\u2060-\u2060");
}

/** As a screen reader says it: each letter and digit apart, the two groups apart, so it is never
 * read as a word. */
export function spokenReference(reference: string): string {
  return reference
    .split("-")
    .map((group) => group.replace(/(.)(?=.)/gu, "$1 "))
    .join(", ");
}
