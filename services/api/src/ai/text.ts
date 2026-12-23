// Words as the guidance compares them (./language.ts, ./facts.ts): `app.fold`'s own rule, in the server.

/** Lower case, without accents, every run of anything but letters and digits one space. */
export function folded(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
