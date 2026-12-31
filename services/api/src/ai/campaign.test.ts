import { describe, expect, it } from "vitest";
import { REMOVED } from "@monbro/domain/text";
import { readTerms, validatedTerms, type Reading } from "./campaign.ts";
import { withoutContacts } from "./contacts.ts";
import { termsContextOf } from "./prompts.ts";

/** Wednesday 2 December 2026, 8:40. */
const NOW = BigInt(Date.parse("2026-12-02T08:40:00Z")) * 1_000n;

type Said = readonly [said: string, what: string, value?: number | undefined];
/** `text` as a message's words reach the model and the reading: cleaned of contact details (../guidance-messages.ts). */
const cleaned = (text: string): string =>
  (JSON.parse(termsContextOf(withoutContacts(text))) as { readonly words: string }).words;
/** What a model that quotes `facts` ([its words, about what, the number it gives]) has the server read of `text`. */
function read(text: string, facts: readonly Said[]): Reading {
  const answer = JSON.stringify({ facts: facts.map(([said, what, value = null]) => ({ said, what, value })) });
  const checked = validatedTerms(answer, termsContextOf(cleaned(text)));
  return "ok" in checked ? readTerms(checked.ok, cleaned(text), NOW) : { heard: {}, unsure: [] };
}
/** One price, the whole text its quote. */
const price = (text: string, value: number) => read(text, [[text, "PRICE", value]]);

describe("a plan's terms in a shop's words (ai §10.1; T1, T67)", () => {
  it("each value said is read, and nothing else", () => {
    const text =
      "30 pièces, 15 000 au début, 12 000 à partir de 10 acheteurs, 10 000 à partir de 20, acompte 3 000, au moins 5 " +
      "acheteurs, garantie 6 mois, ça finit vendredi à 18 h, retrait de lundi à samedi";
    expect(
      read(text, [
        ["30 pièces", "PLACES", 30],
        ["15 000 au début", "PRICE", 15_000],
        ["12 000 à partir de 10 acheteurs", "PRICE", 12_000],
        ["10 000 à partir de 20", "PRICE", 10_000],
        ["acompte 3 000", "DEPOSIT", 3_000],
        ["au moins 5 acheteurs", "MINIMUM", 5],
        ["garantie 6 mois", "WARRANTY", 6],
        ["ça finit vendredi à 18 h", "END"],
        ["retrait de lundi à samedi", "PICKUP"],
      ]),
    ).toEqual({
      heard: {
        places: 30,
        minimum: 5,
        warranty_months: 6,
        tiers: [
          { from: 1, unit_xof: 15_000 },
          { from: 10, unit_xof: 12_000 },
          { from: 20, unit_xof: 10_000 },
        ],
        upfront: "deposit",
        deposit_xof: 3_000,
        closes_on: "2026-12-04",
        closes_time: "18:00",
        pickup_from: "2026-12-07",
        pickup_until: "2026-12-12",
      },
      unsure: [],
    });
  });

  it("the server reads the number, not the model (T67)", () => {
    expect(read("trente pièces", [["trente pièces", "PLACES", 30]]).heard).toEqual({ places: 30 });
    expect(read("30 sacs de 25 kg", [["30 sacs de 25 kg", "PLACES", 30]]).heard).toEqual({ places: 30 });
    expect(read("au moins 5 acheteurs", [["5 acheteurs", "MINIMUM"]]).heard).toEqual({ minimum: 5 });
  });

  // Another number than the model's, none, two of them, a share, a number cut short, or one of something else.
  it.each<readonly [string, string, string, number | undefined, string]>([
    ["trente pièces", "trente pièces", "PLACES", 40, "places"],
    ["30 pièces en 2 couleurs", "30 pièces en 2 couleurs", "PLACES", 32, "places"],
    ["des pièces", "des pièces", "PLACES", 30, "places"],
    ["20 ou 30 pièces", "20 ou 30 pièces", "PLACES", 20, "places"],
    ["20 ou 30 pièces", "30 pièces", "PLACES", 30, "places"],
    ["30 pièces, non 40 pièces", "30 pièces, non 40 pièces", "PLACES", 30, "places"],
    ["30 pièces, non 40 pièces", "30 pièces", "PLACES", 30, "places"],
    ["30 pièces par jour", "30 pièces", "PLACES", 30, "places"],
    ["environ 30 pièces", "30 pièces", "PLACES", 30, "places"],
    ["30 acheteurs minimum", "30 acheteurs minimum", "PLACES", 30, "places"],
    ["10 ou 15 acheteurs minimum", "10 ou 15 acheteurs minimum", "MINIMUM", 10, "minimum"],
    ["30 pièces", "30 pièces", "MINIMUM", 30, "minimum"],
    ...["20 à 30 pièces", "20-30 pièces", "20/30 pièces", "entre 20 et 30 pièces"].flatMap(
      (text): (readonly [string, string, string, number, string])[] => [
        [text, "30 pièces", "PLACES", 30, "places"],
        [text, "20", "PLACES", 20, "places"],
      ],
    ),
    ["2 pièces maximum par client", "2 pièces maximum", "PLACES", 2, "places"],
    ["30 cartons de 12 pièces", "12 pièces", "PLACES", 12, "places"],
    ["moins de 30 pièces", "30 pièces", "PLACES", 30, "places"],
    ["30 acheteurs maximum", "30 acheteurs maximum", "MINIMUM", 30, "minimum"],
    ["minimum 3 000 d'avance", "minimum 3 000", "MINIMUM", 3_000, "minimum"],
    ["minimum 10 pièces par client", "minimum 10", "MINIMUM", 10, "minimum"],
    ["il y a déjà 8 clients intéressés", "8 clients", "MINIMUM", 8, "minimum"],
    ["garantie 1 an et demi", "garantie 1 an", "WARRANTY", 1, "warranty_months"],
    ["garantie 6 à 12 mois", "12 mois", "WARRANTY", 12, "warranty_months"],
    ["pas de garantie après 6 mois", "6 mois", "WARRANTY", 6, "warranty_months"],
    ["pas de garantie pour la batterie", "pas de garantie", "WARRANTY", undefined, "warranty_months"],
    ["payable en 3 mois", "3 mois", "WARRANTY", 3, "warranty_months"],
    ["garantie 1,5 an", "garantie 1,5 an", "WARRANTY", 1.5, "warranty_months"],
    ["garantie 1 an et demi", "garantie 1 an et demi", "WARRANTY", 1, "warranty_months"],
    ["garantie 6 à 12 mois", "garantie 6 à 12 mois", "WARRANTY", 6, "warranty_months"],
    [
      "garantie constructeur sans facture",
      "garantie constructeur sans facture",
      "WARRANTY",
      undefined,
      "warranty_months",
    ],
  ])("« %s », of which « %s » is said to be a %s of %s", (text, said, what, value, field) => {
    expect(read(text, [[said, what, value]])).toEqual({ heard: {}, unsure: [field] });
  });

  // It's a deposit; how much, the shop writes.
  it.each<readonly [string, string, number | undefined]>([
    ["20 % d'acompte", "20 % d'acompte", 20],
    ["un acompte de 20 %", "un acompte de 20", 20],
    ["vingt pour cent d'acompte", "vingt pour cent d'acompte", 20],
    ["acompte la moitié de 15 000", "acompte la moitié de 15 000", 7_500],
    ["acompte la moitié de 15 000", "acompte la moitié de 15 000", 15_000],
    ["acompte 3 mille", "acompte 3", 3],
    ["acompte 3 000 à 5 000", "acompte 3 000", 3_000],
    ["prix 15 000 acompte compris", "15 000 acompte compris", 15_000],
    ["0 F d'avance", "0 F d'avance", 0],
    ["acompte 3 000 ou 5 000", "acompte 3 000 ou 5 000", 3_000],
    ["acompte 3 000 ou 5 000", "acompte 3 000", 3_000],
    ["un acompte", "un acompte", undefined],
  ])("« %s », of which « %s » is said to be a deposit of %s", (text, said, value) => {
    expect(read(text, [[said, "DEPOSIT", value]])).toEqual({ heard: { upfront: "deposit" }, unsure: ["deposit_xof"] });
  });

  it.each<readonly [string, string]>([
    ["pas d'acompte", "DEPOSIT"],
    ["pa d'acompte", "DEPOSIT"],
    ["jamais d'avance", "DEPOSIT"],
    ["rien à payer d'avance", "DEPOSIT"],
    ["tout payé d'avance", "DEPOSIT"],
    ["ss acompte", "DEPOSIT"],
    ["on paie tout", "FULL"],
    ["on paie tout à la réception", "FULL"],
    ["on paie tout quand on récupère", "FULL"],
    ["tout payé en 3 fois", "FULL"],
    ["tout compris", "FULL"],
    ["on paie tout au retrait", "FULL"],
    ["paiement complet à la livraison", "FULL"],
    ["on paie en ligne", "FULL"],
    ["pas besoin de tout payer", "FULL"],
    ["tout en ligne, ou à la boutique", "FULL"],
    ["on peut tout commander en ligne", "FULL"],
    ["tout le stock est réservé", "FULL"],
    ["reste 12 000 à payer au retrait", "DEPOSIT"],
    ["paiement à la livraison", "DEPOSIT"],
  ])("« %s », said to be about %s, says nothing of what's paid first", (text, what) => {
    expect(read(text, [[text, what]])).toEqual({ heard: {}, unsure: ["upfront"] });
  });

  it("what's said beside the prices leaves them sure, when it changes none", () => {
    const text =
      "c'est moins cher à plusieurs, le prix baisse quand on est nombreux : 15 000 au début, livraison 1 000 F";
    expect(
      read(text, [
        ["15 000 au début", "PRICE", 15_000],
        ["livraison 1 000 F", "OTHER"],
      ]).heard,
    ).toEqual({ tiers: [{ from: 1, unit_xof: 15_000 }] });
  });

  it.each([
    "stock de départ 30 pièces, 15 000 au départ, 12 000 dès 10",
    "stock initial 30 pièces, 15 000 au départ, 12 000 dès 10, c'est mon dernier prix, départ lundi",
  ])("a stock or a day « de départ » says nothing of a price: « %s »", (text) => {
    const facts = [
      ["30 pièces", "PLACES", 30],
      ["15 000 au départ", "PRICE", 15_000],
      ["12 000 dès 10", "PRICE", 12_000],
    ] as const;
    const tiers = [
      { from: 1, unit_xof: 15_000 },
      { from: 10, unit_xof: 12_000 },
    ];
    expect(read(text, facts).heard.tiers).toEqual(tiers);
  });

  it.each([
    "30 pièces, prix de départ 18 000, 15 000 à partir de 10",
    "prix de départ, 18 000. 15 000 à partir de 10",
    "Prix de départ (18 000), puis 15 000 à partir de 10",
    "Le prix de départ c'est 18 000 F, 15 000 à partir de 10",
    "Prix unitaire de départ, 18 000. 15 000 à partir de 10",
    "Prix de vente initial (18 000), 15 000 à partir de 10",
    "18 000 c'est le prix de départ, 15 000 à partir de 10",
  ])(
    "the price named first is the one from one piece, though its quote is its amount alone (ADR-107): « %s »",
    (text) => {
      const facts = [
        ["18 000", "PRICE", 18_000],
        ["15 000 à partir de 10", "PRICE", 15_000],
      ] as const;
      const tiers = [
        { from: 1, unit_xof: 18_000 },
        { from: 10, unit_xof: 15_000 },
      ];
      expect(read(text, facts).heard.tiers).toEqual(tiers);
    },
  );

  it("a figure with a point stays one number beside the first price's name (ADR-107)", () => {
    const facts = [
      ["18.000 F", "PRICE", 18_000],
      ["15.000 F dès 10", "PRICE", 15_000],
    ] as const;
    const tiers = [
      { from: 1, unit_xof: 18_000 },
      { from: 10, unit_xof: 15_000 },
    ];
    expect(read("Prix de départ, 18.000 F. 15.000 F dès 10", facts).heard.tiers).toEqual(tiers);
  });

  it("a quote cut short of what changes it says nothing sure", () => {
    expect(read("on paie tout à la livraison", [["on paie tout", "FULL"]])).toEqual({ heard: {}, unsure: ["upfront"] });
    expect(read("acompte 3 mille", [["acompte 3", "DEPOSIT", 3_000]]).heard).toEqual({
      upfront: "deposit",
      deposit_xof: 3_000,
    });
    // A tier's own buyers are no minimum.
    const tier = "12 000 à partir de 10 acheteurs";
    expect(
      read(tier, [
        [tier, "PRICE", 12_000],
        ["10 acheteurs", "MINIMUM", 10],
      ]),
    ).toEqual({ heard: { tiers: [{ from: 10, unit_xof: 12_000 }] }, unsure: ["minimum"] });
  });

  it("no deposit and the whole price first are one thing said twice", () => {
    const text = "pas d'acompte, on paie tout en ligne";
    expect(
      read(text, [
        ["pas d'acompte", "DEPOSIT"],
        ["on paie tout en ligne", "FULL"],
      ]),
    ).toEqual({ heard: { upfront: "full" }, unsure: [] });
  });

  // Each « what » is quoted just as it's given; the rest of the words, no fact quotes.
  it.each<readonly [string, readonly (readonly [string, string, number])[], unknown]>([
    [
      "15 000 au début, un bon de 2 000 à partir de 10",
      [
        ["15 000 au début", "PRICE", 15_000],
        ["un bon de 2 000 à partir de 10", "PRICE", 2_000],
      ],
      "tiers",
    ],
    [
      "15 000 au début - 2 000 dès 10",
      [
        ["15 000 au début", "PRICE", 15_000],
        ["2 000 dès 10", "PRICE", 2_000],
      ],
      "tiers",
    ],
    [
      "15 000 au début. La remise pour les groupes : 8 000 dès 10",
      [
        ["15 000 au début", "PRICE", 15_000],
        ["8 000 dès 10", "PRICE", 8_000],
      ],
      "tiers",
    ],
    ["à partir de 10 acheteurs, 12 000", [["12 000", "PRICE", 12_000]], "tiers"],
    ["12 000 (à partir de 10 acheteurs)", [["12 000", "PRICE", 12_000]], "tiers"],
    ["le Samsung A 14 à 90 000", [["le Samsung A 14 à 90 000", "PRICE", 90_000]], "tiers"],
    ["un matelas 2 personnes à 60 000", [["un matelas 2 personnes à 60 000", "PRICE", 60_000]], "tiers"],
    ["la caution 5 000", [["la caution 5 000", "PRICE", 5_000]], "tiers"],
    ["quantité maximum par personne : 2 pièces", [["2 pièces", "PLACES", 2]], "places"],
    ["2 pièces chacun", [["2 pièces chacun", "PLACES", 2]], "places"],
    ["à partir de 10 personnes le prix tombe à 12 000", [["à partir de 10 personnes", "MINIMUM", 10]], "minimum"],
    ["garantie moins de 6 mois", [["garantie moins de 6 mois", "WARRANTY", 6]], "warranty_months"],
  ])("« %s » says nothing sure of the %s it's quoted for", (text, facts, field) => {
    const { heard, unsure } = read(text, facts);
    expect(heard).not.toHaveProperty(String(field));
    expect(unsure).toContain(field);
  });

  it("the words before a colon go with the price", () => {
    expect(read("quand on est dix ça fait : 12 000", [["12 000", "PRICE", 12_000]]).heard).toEqual({
      tiers: [{ from: 10, unit_xof: 12_000 }],
    });
  });

  it("a shop's phone number beside the prices changes none of them (T68)", () => {
    const left = (words: string) =>
      read(`15 000 au début, 12 000 dès 10, ${words}`, [
        ["15 000 au début", "PRICE", 15_000],
        ["12 000 dès 10", "PRICE", 12_000],
      ]);
    expect(left(`appelez-moi au ${REMOVED}`).heard).toEqual({
      tiers: [
        { from: 1, unit_xof: 15_000 },
        { from: 10, unit_xof: 12_000 },
      ],
    });
    expect(left(`${REMOVED} dès 20`)).toEqual({ heard: {}, unsure: ["tiers"] });
  });

  it.each(["dès lundi", "à partir de lundi", "dès lundi à 8 h"])("« %s » is when it starts, not the end", (said) => {
    expect(read(said, [[said, "END"]]).heard).toEqual({});
  });

  it("two values for one field are none, and the shop writes it", () => {
    const two = read("30 pièces, non 40 pièces", [
      ["30 pièces", "PLACES", 30],
      ["40 pièces", "PLACES", 40],
    ]);
    expect(two).toEqual({ heard: {}, unsure: ["places"] });
    const both = read("acompte 3 000 ou tout payé", [
      ["acompte 3 000", "DEPOSIT", 3_000],
      ["tout payé", "FULL"],
    ]);
    expect(both).toEqual({ heard: {}, unsure: ["upfront"] });
  });

  it.each<readonly [string, readonly (readonly [string, string, number])[], unknown]>([
    ["15 000 F", [["15 000 F", "PRICE", 15_000]], [{ from: 1, unit_xof: 15_000 }]],
    [
      "12 000 à 10, 15 000 pour les 9 premiers",
      [
        ["12 000 à 10", "PRICE", 12_000],
        ["15 000 pour les 9 premiers", "PRICE", 15_000],
      ],
      [
        { from: 1, unit_xof: 15_000 },
        { from: 10, unit_xof: 12_000 },
      ],
    ],
    [
      "15 000 au début, ça descend à 12 000 dès 10",
      [
        ["15 000 au début", "PRICE", 15_000],
        ["ça descend à 12 000 dès 10", "PRICE", 12_000],
      ],
      [
        { from: 1, unit_xof: 15_000 },
        { from: 10, unit_xof: 12_000 },
      ],
    ],
    [
      "12 000 pour 10, 10 000 pour 20",
      [
        ["12 000 pour 10", "PRICE", 12_000],
        ["10 000 pour 20", "PRICE", 10_000],
      ],
      [
        { from: 10, unit_xof: 12_000 },
        { from: 20, unit_xof: 10_000 },
      ],
    ],
    [
      "12 000 dès 10 acheteurs, 15 000 avant",
      [
        ["12 000 dès 10 acheteurs", "PRICE", 12_000],
        ["15 000 avant", "PRICE", 15_000],
      ],
      [
        { from: 1, unit_xof: 15_000 },
        { from: 10, unit_xof: 12_000 },
      ],
    ],
    [
      "je fais 30 matelas à 15 000, si 10 personnes prennent je baisse à 12 000",
      [
        ["30 matelas", "PLACES", 30],
        ["15 000", "PRICE", 15_000],
        ["si 10 personnes prennent je baisse à 12 000", "PRICE", 12_000],
      ],
      [
        { from: 1, unit_xof: 15_000 },
        { from: 10, unit_xof: 12_000 },
      ],
    ],
    [
      "15 000, puis 12 000 à partir de 10",
      [
        ["15 000", "PRICE", 15_000],
        ["12 000 à partir de 10", "PRICE", 12_000],
      ],
      [
        { from: 1, unit_xof: 15_000 },
        { from: 10, unit_xof: 12_000 },
      ],
    ],
    // A price that rises is what was said: the page's own check says it (T31).
    [
      "10 000 au début puis 12 000 à partir de 10",
      [
        ["10 000 au début", "PRICE", 10_000],
        ["12 000 à partir de 10", "PRICE", 12_000],
      ],
      [
        { from: 1, unit_xof: 10_000 },
        { from: 10, unit_xof: 12_000 },
      ],
    ],
  ])("prices: « %s »", (text, facts, tiers) => {
    expect(read(text, facts).heard.tiers).toEqual(tiers);
  });

  it.each<readonly [string, number, number]>([
    ["de 10 à 19 acheteurs 12 000", 12_000, 10],
    ["12 000 de 10 jusqu'à 19 acheteurs", 12_000, 10],
    ["entre 10 et 19 personnes : 12 000 F", 12_000, 10],
    ["de 0 à 9 acheteurs 15 000", 15_000, 1],
    ["jusqu'à 9 acheteurs 15 000", 15_000, 1],
    ["15 000 pour moins de 10 personnes", 15_000, 1],
    ["12 000 F l'unité dès 10 personnes", 12_000, 10],
    ["si on est 25 je fais à 6 mille", 6_000, 25],
    ["à 10 personnes c'est 12 000", 12_000, 10],
    ["12 000 quand 10 acheteurs participent", 12_000, 10],
    ["12 000 le sac de 25 kg à partir de 10 acheteurs", 12_000, 10],
    ["20 et plus : 10 000", 10_000, 20],
    ["12 000 si 10 personnes commandent", 12_000, 10],
    ["12 000 à partir de 10 commandes", 12_000, 10],
    ["12 000 à partir du 10e", 12_000, 10],
    ["12 000 au 10ème acheteur", 12_000, 10],
    ["15 000 le matelas", 15_000, 1],
    ["la chaise à 15 000", 15_000, 1],
    ["la télé Samsung 43 pouces à 150 000", 150_000, 1],
    ["prix unitaire 15 000 F seulement", 15_000, 1],
    ["on commence à 15 000", 15_000, 1],
    ["sinon 15 000", 15_000, 1],
    ["15 000 au départ", 15_000, 1],
    ["le prix au départ c'est 15 000", 15_000, 1],
    ["dès le départ 15 000", 15_000, 1],
    ["15 000 dès le début", 15_000, 1],
    ["le prix avant 10 acheteurs : 15 000", 15_000, 1],
    // « Prix de départ » is the plan's own first price (the founder, 31 December 2026; ADR-107).
    ["prix de départ 18 000", 18_000, 1],
    ["18 000 de départ", 18_000, 1],
    ["18 000 de début", 18_000, 1],
    ["prix départ : 18 000 F", 18_000, 1],
    ["le prix initial est 18 000", 18_000, 1],
    ["le prix du début c'est 18 000", 18_000, 1],
    ["18 000 F CFA prix de départ", 18_000, 1],
    ["prix de départ 18 000 à partir de 1 pièce", 18_000, 1],
    ["18 000 au départ à partir de 1 acheteur", 18_000, 1],
    // A plan's prices count pieces, whoever takes them (ADR-095): the shop may say either.
    ["12 000 à 10 pièces", 12_000, 10],
    ["12 000 à partir de 10 pièces", 12_000, 10],
    ["12 000 dès 10 unités", 12_000, 10],
    ["12 000 quand on atteint 10 pièces", 12_000, 10],
    ["si 10 pièces sont vendues 12 000", 12_000, 10],
    ["12 000 pour 10 pièces et plus", 12_000, 10],
    ["10 pièces et plus : 12 000", 12_000, 10],
  ])("« %s » is %i F from %i", (text, value, from) => {
    expect(price(text, value)).toEqual({ heard: { tiers: [{ from, unit_xof: value }] }, unsure: [] });
  });

  // A reduction, a share, a number that counts no buyer, or words that make it another price than one for all.
  it.each<readonly [string, number]>([
    ["moins 2 000 à partir de 10 acheteurs", 2_000],
    ["on baisse de 1 000 à partir de 10", 1_000],
    ["2 000 de moins à partir de 10", 2_000],
    ["10 % à partir de 20 acheteurs", 10],
    ["12 000 dès 10 acheteurs jusqu'à vendredi", 12_000],
    ["première baisse 12 000 à 10 acheteurs", 12_000],
    ["15 000 au début, 12 000 dès 10", 12_000],
    ["15 000 au début, 12 000 dès 10", 15_000],
    ["le prix descend jusqu'à 10 000", 10_000],
    ["le prix descend à 10 000", 10_000],
    ["10 000 pour le dernier palier", 10_000],
    ["12 000 le sac de 25 kg à la caisse 3", 12_000],
    ["-2 000 dès 10", 2_000],
    ["–1 000 à partir de 10", 1_000],
    ["la livraison 1 000 F", 1_000],
    ["12 000 la première semaine", 12_000],
    ["prix normal 15 000", 15_000],
    // What one costs without the plan, which a plan doesn't say; and a first price for a number of buyers.
    ["prix de départ 18 000 à 10 acheteurs", 18_000],
    ["prix de départ à partir de 12 000", 12_000],
    // Something else « de départ », though it was quoted as a price.
    ["une mise de départ de 5 000", 5_000],
    ["un apport de départ 5 000", 5_000],
    ["le stock de départ 1 000", 1_000],
    ["12 000 après le départ", 12_000],
    ...["à la base c'est", "à l'origine", "le vrai prix c'est", "le plein tarif", "le normal c'est"].map(
      (name): readonly [string, number] => [`${name} 18 000`, 18_000],
    ),
    ["le prix d'avant c'est 18 000", 18_000],
    ["ancien prix 20 000", 20_000],
    ["chez le concurrent c'est 14 000", 14_000],
    ["le prix final 10 000", 10_000],
    ["12 000 pour 10", 12_000],
    ["15 000 avant", 15_000],
    ["15 000 avec 5 000 payé avant", 15_000],
    ["15 000 dès 5 unités par client", 15_000],
    ["12 000 à partir du 10 décembre", 12_000],
    ["12 000 pendant 3 jours", 12_000],
    ["12 000 le lot de 2", 12_000],
    ["12 000 pour 2 pièces", 12_000],
    // What each buyer takes is another number than the plan's pieces (ADR-095).
    ["12 000 à 3 pièces chacun", 12_000],
    ["12 000 à partir de 3 pièces chacun", 12_000],
    ["12 000 pour chaque client à 3 pièces", 12_000],
    ["les clients à 3 pièces et plus paient 12 000", 12_000],
    ["3 pièces et plus le client : 12 000", 12_000],
    ["12 000 pour une commande à 3 pièces et plus", 12_000],
    ["12 000 à 3 pièces la commande", 12_000],
    ["12 000 quand les gens prennent 3 pièces", 12_000],
    ["le carton 12 000 à 10 pièces", 12_000],
    ["le paquet 5 000 à 12 pièces", 5_000],
    ["2 par personne à 12 000", 12_000],
    ["15 000 au lieu de 20 000", 15_000],
    ["12 000 à partir de 10 acheteurs", 10],
    ["entre 12 000 et 15 000 pour 10 personnes", 12_000],
    ["12 000 dès les 10 premiers", 12_000],
  ])("« %s », said to be a price of %i, is none", (text, value) => {
    expect(price(text, value)).toEqual({ heard: {}, unsure: ["tiers"] });
  });

  it.each<readonly [string, readonly Said[]]>([
    // Which comes from how many buyers isn't said.
    [
      "15 000 puis 12 000",
      [
        ["15 000", "PRICE", 15_000],
        ["12 000", "PRICE", 12_000],
      ],
    ],
    [
      "15 000 à 10, 12 000 à 10",
      [
        ["15 000 à 10", "PRICE", 15_000],
        ["12 000 à 10", "PRICE", 12_000],
      ],
    ],
    // A price without the plan among its own, whatever quotes its name; or a first price that another quote gives.
    ...[
      "18 000, 15 000 à partir de 10, prix de départ 20",
      "Prix de départ sans le plan, 18 000. 15 000 à partir de 10",
      "Prix de départ en boutique (18 000), 15 000 à partir de 10",
      "Prix de départ avant remise, 18 000. 15 000 à partir de 10",
      "Prix de départ usine, 18 000. 15 000 à partir de 10",
      "18 000 (prix normal), 15 000 à partir de 10",
      "Montant de base, 18 000, 15 000 à partir de 10",
      "Prix d'origine : 18 000, 15 000 à partir de 10",
    ].map((text): readonly [string, readonly Said[]] => [
      text,
      [
        ["18 000", "PRICE", 18_000],
        ["15 000 à partir de 10", "PRICE", 15_000],
      ],
    ]),
    [
      "mon prix initial c'est 18 000 : 15 000 au départ, 12 000 dès 10",
      [
        ["18 000", "OTHER"],
        ["15 000 au départ", "PRICE", 15_000],
        ["12 000 dès 10", "PRICE", 12_000],
      ],
    ],
    // What a quote cut short leaves out.
    ["moins 2 000 à partir de 10", [["2 000 à partir de 10", "PRICE", 2_000]]],
    ["une remise : 2 000 à partir de 10", [["2 000 à partir de 10", "PRICE", 2_000]]],
    ["12 000 ou 13 000 à partir de 10", [["12 000", "PRICE", 12_000]]],
    ["12 000 le lot de 2", [["12 000", "PRICE", 12_000]]],
    ["12 000 pendant 3 jours", [["12 000", "PRICE", 12_000]]],
    ["reste 12 000 au retrait", [["12 000", "PRICE", 12_000]]],
    ["acompte 3 000", [["3 000", "PRICE", 3_000]]],
    ["livraison 1 000 F", [["1 000 F", "PRICE", 1_000]]],
    ...["on retire", "on descend de", "vous économisez", "vous gagnez", "cadeau de"].map(
      (off): readonly [string, readonly Said[]] => [
        `15 000 au début, ${off} 1 000 à partir de 10`,
        [
          ["15 000 au début", "PRICE", 15_000],
          ["1 000 à partir de 10", "PRICE", 1_000],
        ],
      ],
    ),
    // A price, or a reduction, that no quote is of, or that one gives as something else.
    [
      "15 000 au début, 12 000 à partir de 10",
      [
        ["15 000 au début", "PRICE", 15_000],
        ["12 000 à partir de 10", "OTHER"],
      ],
    ],
    ["150 000 au début, dès 10, 120 000", [["150 000 au début", "PRICE", 150_000]]],
    ["15 000 au début, 12 000 dès 10", [["15 000 au début", "PRICE", 15_000]]],
    ["15 000 au début, moins 2 000 dès 10", [["15 000 au début", "PRICE", 15_000]]],
    [
      "15 000 au début, moins 10 % dès 10",
      [
        ["15 000 au début", "PRICE", 15_000],
        ["moins 10 % dès 10", "OTHER"],
      ],
    ],
  ])("no prices are read of « %s », quoted as %j", (text, facts) => {
    expect(read(text, facts)).toEqual({ heard: {}, unsure: ["tiers"] });
  });

  it.each<readonly [string, string, number | undefined, Reading]>([
    [
      "acompte 3 000 et le reste au retrait",
      "DEPOSIT",
      3_000,
      { heard: { upfront: "deposit", deposit_xof: 3_000 }, unsure: [] },
    ],
    ["on paie tout en ligne", "FULL", undefined, { heard: { upfront: "full" }, unsure: [] }],
    ["tout payé d'avance", "FULL", undefined, { heard: { upfront: "full" }, unsure: [] }],
    ["garantie un an", "WARRANTY", 1, { heard: { warranty_months: 12 }, unsure: [] }],
    ["garantie deux ans", "WARRANTY", 2, { heard: { warranty_months: 24 }, unsure: [] }],
    ["sans garantie", "WARRANTY", undefined, { heard: { warranty_months: 0 }, unsure: [] }],
    ["garantie constructeur", "WARRANTY", undefined, { heard: {}, unsure: ["warranty_months"] }],
    ["pendant 5 jours", "END", undefined, { heard: { closes_on: "2026-12-07" }, unsure: [] }],
    ["jusqu'à 18 h", "END", undefined, { heard: { closes_time: "18:00" }, unsure: [] }],
    ["vendredi minuit", "END", undefined, { heard: { closes_on: "2026-12-04" }, unsure: ["closes_time"] }],
    ["vendredi ou samedi", "END", undefined, { heard: {}, unsure: ["closes_on"] }],
    ["la semaine prochaine", "END", undefined, { heard: {}, unsure: ["closes_on"] }],
    ["vendredi à 18:00", "END", undefined, { heard: { closes_on: "2026-12-04", closes_time: "18:00" }, unsure: [] }],
    ["vendredi 18 h et demie", "END", undefined, { heard: { closes_on: "2026-12-04" }, unsure: ["closes_time"] }],
    ["dans 5 h", "END", undefined, { heard: {}, unsure: ["closes_on", "closes_time"] }],
    ["avant vendredi 18 h", "END", undefined, { heard: { closes_on: "2026-12-04", closes_time: "18:00" }, unsure: [] }],
    ["avant vendredi", "END", undefined, { heard: {}, unsure: ["closes_on"] }],
    ["le plan dure une semaine", "END", undefined, { heard: { closes_on: "2026-12-09" }, unsure: [] }],
    // The hour is said, and a day that isn't one: the page must not keep the day it had.
    ...["la semaine prochaine à 18 h", "vendredi 5 décembre à 18 h"].map(
      (words): readonly [string, string, undefined, Reading] => [
        words,
        "END",
        undefined,
        { heard: { closes_time: "18:00" }, unsure: ["closes_on"] },
      ],
    ),
    ...["ça commence lundi pour 5 jours", "ouverture vendredi", "on publie lundi", "la veille du 10 décembre"].map(
      (words): readonly [string, string, undefined, Reading] => [
        words,
        "END",
        undefined,
        { heard: {}, unsure: ["closes_on"] },
      ],
    ),
    ["04/01/2027", "END", undefined, { heard: { closes_on: "2027-01-04" }, unsure: [] }],
    ["retrait samedi", "PICKUP", undefined, { heard: { pickup_from: "2026-12-05" }, unsure: [] }],
    ["retrait jusqu'au 10", "PICKUP", undefined, { heard: { pickup_until: "2026-12-10" }, unsure: [] }],
    ...[
      "retrait bientôt",
      "retrait le lendemain",
      "retrait vendredi ou samedi",
      "retrait après le 10",
      "retrait du 15 au 10",
      "retrait 2 jours après",
      "la boutique est fermée dimanche",
      "retrait jusqu'au 20 à partir du 15",
      "retrait pendant 5 jours",
      "retrait de lundi à samedi sauf mercredi",
    ].map((words): readonly [string, string, undefined, Reading] => [
      words,
      "PICKUP",
      undefined,
      { heard: {}, unsure: ["pickup_from", "pickup_until"] },
    ]),
    [
      "retrait samedi et le lendemain",
      "PICKUP",
      undefined,
      { heard: { pickup_from: "2026-12-05", pickup_until: "2026-12-06" }, unsure: [] },
    ],
    ["couleur blanche", "OTHER", undefined, { heard: {}, unsure: [] }],
  ])("« %s »", (text, what, value, reading) => {
    expect(read(text, [[text, what, value]])).toEqual(reading);
  });

  it("the days to collect come after the end, wherever it's said, or are none", () => {
    const both = (text: string, pickup: string, end: string) =>
      read(text, [
        [pickup, "PICKUP"],
        [end, "END"],
      ]);
    expect(
      both(
        "retrait samedi et dimanche, le plan finit dans 8 jours",
        "retrait samedi et dimanche",
        "finit dans 8 jours",
      ),
    ).toEqual({
      heard: { closes_on: "2026-12-10", pickup_from: "2026-12-12", pickup_until: "2026-12-13" },
      unsure: [],
    });
    const unsure = ["pickup_from", "pickup_until"];
    // The 8th is before the end, and a plan that ends on a Friday can be collected that Friday or the next.
    expect(both("finit le 10, retrait du 8 au 12", "retrait du 8 au 12", "finit le 10")).toEqual({
      heard: { closes_on: "2026-12-10" },
      unsure,
    });
    expect(both("finit vendredi, retrait vendredi", "retrait vendredi", "finit vendredi")).toMatchObject({ unsure });
    expect(both("finit bientôt, retrait samedi", "retrait samedi", "finit bientôt")).toEqual({
      heard: {},
      unsure: ["closes_on", ...unsure],
    });
  });

  it("a quote cut short is read with what stands beside it", () => {
    expect(read("je vends à 12 000 à partir de 10 acheteurs", [["12 000", "PRICE", 12_000]]).heard).toEqual({
      tiers: [{ from: 10, unit_xof: 12_000 }],
    });
    expect(read("ça finit vendredi, ou samedi", [["finit vendredi", "END"]])).toEqual({
      heard: {},
      unsure: ["closes_on"],
    });
    expect(read("ça finit samedi 12 h", [["finit samedi 12", "END"]]).heard).toEqual({
      closes_on: "2026-12-05",
      closes_time: "12:00",
    });
  });

  it("a number no field holds isn't one", () => {
    expect(read("2 000 000 pièces", [["2 000 000 pièces", "PLACES", 2_000_000]])).toEqual({
      heard: {},
      unsure: ["places"],
    });
  });
});

describe("a model's answer about a plan's terms (ai §12.2; T67, T68)", () => {
  const context = termsContextOf("12 000 à partir de 10 acheteurs, sans acompte, appelez le 70 12 34 56");
  const answer = (...facts: readonly object[]) => validatedTerms(JSON.stringify({ facts }), context);

  it("keeps the places of the words and the numbers, and none of the words", () => {
    expect(
      answer(
        { said: "12 000 à partir de 10 acheteurs", what: "PRICE", value: 12_000 },
        { said: "sans acompte", what: "DEPOSIT", value: "aucun" },
      ),
    ).toEqual({
      ok: {
        facts: [
          { what: "PRICE", value: 12_000, at: [0, 1, 2, 3, 4, 5, 6] },
          { what: "DEPOSIT", value: null, at: [7, 8] },
        ],
      },
    });
  });

  it("a price that isn't in its own words, or a fact about nothing of a plan, is asked for again", () => {
    const price = { said: "12 000 à partir de 10 acheteurs", what: "PRICE", value: 11_000 };
    expect(answer(price)).toMatchObject({ ok: { facts: [{ what: "PRICE" }] }, problems: ["number_not_said"] });
    expect(answer({ said: "sans acompte", what: "BUDGET", value: null })).toEqual({ problems: ["about"] });
    expect(validatedTerms("bonjour", context)).toEqual({ problems: ["not_json"] });
  });

  it("what the shop never said is left out, and no contact detail is given to the model (T68)", () => {
    expect(answer({ said: "30 pièces", what: "PLACES", value: 30 })).toEqual({ ok: { facts: [] }, invented: 1 });
    expect(context).not.toContain("70 12 34 56");
    expect(Object.keys(JSON.parse(context) as object)).toEqual(["mode", "locale", "words"]);
  });
});
