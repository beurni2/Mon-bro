// A request's short reference (FQ48: « P3VN-8JRC », drawn by the server at publication) as a screen
// reader says it: each letter and digit apart, the two groups apart, so it is never read as a word.
// The buyer and the shop say it to each other; it opens nothing (T7) and names no one (T8).
export function spokenReference(reference: string): string {
  return reference
    .split("-")
    .map((group) => group.replace(/(.)(?=.)/gu, "$1 "))
    .join(", ");
}
