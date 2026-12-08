// The Lab's data: the specs' fixtures only (Ben, his zones, Boutique A · Gounghin's fan), and a
// synthetic number ending in 27 as handoff 1's frames show it (T60: no real person's number).
export const fixtures = {
  name: "Ben",
  zones: ["Gounghin", "Pissy", "Patte d’Oie"],
  guestChoices: "Ouagadougou · Gounghin, Pissy et Patte d’Oie",
  link: { product: "Ventilateur sur pied", branch: "Boutique A · Gounghin" },
  phone: "00000027",
  phoneSuffix: "27",
  code: "482916",
} as const;
