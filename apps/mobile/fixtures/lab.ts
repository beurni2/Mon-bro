// The Lab's data: the specs' fixtures only (Ben, his zones, Boutique A · Gounghin's fan, Maison
// Awa · Gounghin), and a synthetic number ending in 27 as handoff 1's frames show it (T60: no real
// person's number).
/** The release check's mark for this file (scripts/release-check.mts): a production build, which
 * leaves the fixtures out (metro.config.js), must hold no copy of it. Never shown. */
export const LAB_FIXTURES_MARK = "monbro-lab-fixtures-5d1e";

export const fixtures = {
  name: "Ben",
  zones: ["Gounghin", "Pissy", "Patte d’Oie"],
  guestChoices: "Ouagadougou · Gounghin, Pissy et Patte d’Oie",
  link: { product: "Ventilateur sur pied", branch: "Boutique A · Gounghin" },
  /** Espace Pro's header on the components sheet: one of the specs' shops and its branch. */
  pro: { business: "Maison Awa", branch: "Gounghin" },
  phone: "00000027",
  phoneSuffix: "27",
  code: "482916",
} as const;
