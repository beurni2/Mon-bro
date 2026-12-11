// The zone search in B03 and Mes zones: as typed, without regard to accents, case, the apostrophe's
// form or extra spaces (ux §04: "Search tolerates accents"): "patte d'oie" and "PATTE D’OIE" both
// find "Patte d’Oie", "pelegre" finds "Pélégré".
export const folded = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’ʼ‘`´]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Whether a name holds what was typed, accents and case aside; nothing typed matches all. */
export function matches(name: string, typed: string): boolean {
  const query = folded(typed);
  return query === "" || folded(name).includes(query);
}
