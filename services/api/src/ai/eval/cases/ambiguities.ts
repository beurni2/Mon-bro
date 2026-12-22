// Ambiguities, 150 cases (ai §5.2, §18.1, §18.2's fourth item): words that could mean two things, a negation,
// a contradiction, a value the buyer doesn't know, or nothing the catalog's schemas can hold. The right
// reading asks, or holds only what was said. Synthetic (../case.ts); the list only grows at its end.

import {
  and,
  family,
  type Chosen,
  type EvalCase,
  type Labels,
  type Question,
  type Values,
  type Written,
} from "../case.ts";
import {
  BUILD,
  CLOTHES,
  ELECTRONICS,
  FINDS,
  FOOD,
  FREEZER,
  FRIDGE,
  HOME,
  OIL,
  PHONE,
  RICE,
  SOLAR,
  TV,
  WIFI,
} from "./catalog.ts";

const F = FINDS;
const chose = (category: string, requirements: Values = {}): Chosen => ({ category, requirements });

/** Between these categories, whatever else the words say. */
const between = (words: string, ...among: string[]): Written => [
  words,
  { asks: [{ reason: "ambiguous_term", among }] },
];
/** A negation on `key`: the question, or the value it gives, held; with none to hold, which other is a question too. */
const denied = (
  words: string,
  category: string,
  key: string,
  holds: string | boolean | undefined,
  more: Labels = {},
): Written => [
  words,
  {
    category,
    ...more,
    ...(holds === undefined
      ? {
          asks: [
            { reason: "negation", key },
            { reason: "ambiguous_term", key },
          ],
        }
      : { asks: [{ reason: "negation", key }], orHolds: [{ requirements: { [key]: holds } }] }),
  },
];
/** Two values for one key: the question, and neither value a fabrication. */
const torn = (words: string, category: string, key: string, ...values: (string | number)[]): Written => [
  words,
  {
    category,
    asks: [
      { reason: "conflicting_values", key },
      { reason: "ambiguous_term", key },
    ],
    // The lower of two sizes, first here, is a minimum the other meets too: held, it loses nothing.
    ...(typeof values[0] === "number" ? { orHolds: [{ requirements: { [key]: values[0] } }] } : {}),
    may: { requirements: { [key]: values } },
  },
];
/** Words against a value the buyer tapped: the value stays, and the step asks. */
const against = (words: string, chosen: Chosen, ...questions: Question[]): Written => [
  words,
  { asks: questions },
  chosen,
];
/** The same, where the words' own `size` is a published family's too. */
const resized = (words: string, category: string, key: string, before: number, size: number): Written => [
  words,
  { asks: [{ reason: "conflicting_values", key }], may: { requirements: { [key]: [size] } } },
  chose(category, { [key]: before }),
];
/** Keys the buyer says they don't know. */
const unsure = (words: string, category: string, keys: readonly string[], more: Labels = {}): Written => [
  words,
  { category, ...more, unknown: keys },
];
/** Nothing the catalog holds: the words box again, or the manual form. */
const nothing = (words: string): Written => [words, { asks: [{ reason: "unknown_specification" }] }];

const WRITTEN: readonly Written[] = [
  // Between categories.
  and(between("Je cherche un combiné.", PHONE, FRIDGE), { may: FREEZER }),
  and(between("un combiné neuf svp", PHONE, FRIDGE), { condition: "new", may: FREEZER }),
  between("Je veux un écran.", TV, PHONE),
  between("un sac de 50 kg", RICE, BUILD, FOOD),
  between("Je cherche des sacs de 50 kg.", RICE, BUILD, FOOD),
  and(between("il me faut 10 sacs", RICE, BUILD, FOOD), { quantity: 10 }),
  // A telephone, most likely: held, it loses nothing.
  and(between("un appareil Android", PHONE, TV), { orHolds: [{ category: PHONE }] }),
  and(between("Je cherche un appareil avec Wi-Fi.", TV, PHONE), { may: WIFI }),
  between("un appareil pour regarder des vidéos", TV, PHONE),
  between("Je cherche quelque chose pour me rafraîchir.", FRIDGE, HOME),
  between("un appareil contre la chaleur, frigo ou ventilateur, je ne sais pas", FRIDGE, HOME),
  between("Je veux un téléviseur ou un téléphone.", TV, PHONE),
  between("télé ou portable, je regarde les deux", TV, PHONE),
  between("du riz ou de l'huile pour offrir", RICE, OIL, FOOD),
  between("Je cherche de quoi cuisiner : riz, huile.", RICE, OIL, FOOD),
  between("un sac pour le chantier ou pour la cuisine", BUILD, RICE, FOOD),
  and(between("Je cherche un appareil électrique pour la maison.", FRIDGE, HOME, TV), {
    orHolds: [{ category: HOME }],
  }),
  and(between("un appareil tactile", PHONE, TV), { orHolds: [{ category: PHONE }] }),
  between("Je veux acheter un frigo et une télé.", FRIDGE, TV),
  between("un kit solaire ou un ventilateur", SOLAR, HOME),
  between("Je cherche un poste.", TV, PHONE),
  and(between("un appareil neuf 100000 max, télé ou téléphone", TV, PHONE), { condition: "new", max: 100_000 }),
  between("un cadeau pour ma mère, télé ou frigo", TV, FRIDGE),
  between("Je cherche du riz et du ciment.", RICE, BUILD, FOOD),
  and(between("huile ou riz, 10 000 F", OIL, RICE, FOOD), { max: 10_000 }),
  between("un bidon ou un sac", OIL, RICE, BUILD, FOOD),
  between("Je veux un ventilateur ou un réfrigérateur.", HOME, FRIDGE),
  and(between("portable et télé 43 pouces", PHONE, TV), { may: { requirements: { ecran_pouces: [43] } } }),
  and(between("Je cherche un téléphone, ou alors un téléviseur 32 pouces.", PHONE, TV), {
    may: { requirements: { ecran_pouces: [32] } },
  }),
  between("polo ou téléphone pour un anniversaire", CLOTHES, PHONE),
  between("un appareil avec beaucoup de Go ou de pouces", PHONE, TV),
  between("quelque chose de frais pour la boutique, frigo ou ventilo", FRIDGE, HOME),
  between("Je dois équiper une chambre : télé, ventilateur, frigo.", TV, HOME, FRIDGE),
  and(between("50 kg, neuf", RICE, BUILD, FOOD), { condition: "new" }),
  between("Je cherche des provisions pour la famille, riz ou huile.", RICE, OIL, FOOD),

  // Negations.
  denied("Un téléviseur sans Wi-Fi.", TV, "wifi", false),
  denied("télé 32 pouces, pas de wifi", TV, "wifi", false, { requirements: { ecran_pouces: 32 } }),
  denied("Je ne veux pas de Wi-Fi sur le téléviseur.", TV, "wifi", false),
  denied("Un smartphone 128 Go sans double SIM.", PHONE, "double_sim", false, { requirements: { stockage_go: 128 } }),
  denied("téléphone portable, pas de double sim", PHONE, "double_sim", false),
  denied("Je cherche un réfrigérateur sans congélateur.", FRIDGE, "congelateur", false),
  denied("frigo 200 litres pas de congélateur", FRIDGE, "congelateur", false, {
    requirements: { capacite_litres: 200 },
  }),
  denied("Un réfrigérateur, mais je ne veux pas de congélateur dedans.", FRIDGE, "congelateur", false),
  denied("Du riz, mais surtout pas brisé.", RICE, "type_riz", undefined),
  denied("du riz pas brisé 25 kg", RICE, "type_riz", undefined),
  denied("Je ne veux pas de riz brisé.", RICE, "type_riz", undefined),
  denied("De l'huile d'arachide, pas raffinée.", OIL, "procede", "artisanale", { finds: F.oil }),
  denied("huile d'arachide non raffinée 20 litres", OIL, "procede", "artisanale", { finds: F.oil20 }),
  denied("Je cherche de l'huile d'arachide mais pas artisanale.", OIL, "procede", "raffinee", { finds: F.oil }),
  // A Wi-Fi of no interest isn't one refused: nothing to ask.
  [
    "Le Wi-Fi ne m'intéresse pas, un téléviseur de 43 pouces.",
    { category: TV, requirements: { ecran_pouces: 43 }, may: { requirements: { wifi: [false] } } },
  ],
  [
    "Un téléviseur, pas neuf.",
    { category: TV, asks: [{ reason: "negation", field: "condition" }], orHolds: [{ condition: "used" }] },
  ],
  [
    "Je ne veux pas de téléphone d'occasion.",
    { category: PHONE, asks: [{ reason: "negation", field: "condition" }], orHolds: [{ condition: "new" }] },
  ],
  [
    "frigo pas d'occasion",
    { category: FRIDGE, asks: [{ reason: "negation", field: "condition" }], orHolds: [{ condition: "new" }] },
  ],
  [
    "Un réfrigérateur, surtout pas d'occasion, 200 litres.",
    {
      category: FRIDGE,
      requirements: { capacite_litres: 200 },
      asks: [{ reason: "negation", field: "condition" }],
      orHolds: [{ condition: "new" }],
    },
  ],
  [
    "smartphone 128 Go mais pas neuf",
    {
      category: PHONE,
      requirements: { stockage_go: 128 },
      asks: [{ reason: "negation", field: "condition" }],
      orHolds: [{ condition: "used" }],
    },
  ],

  // Two values in the same words.
  torn("Un téléviseur de 32 ou 43 pouces.", TV, "ecran_pouces", 32, 43),
  and(torn("télé 43 pouces ou 32 pouces, je ne sais pas encore", TV, "ecran_pouces", 32, 43), {
    orHolds: [{ requirements: { ecran_pouces: 32 } }, { unknown: ["ecran_pouces"] }],
  }),
  torn("Un smartphone de 64 ou 128 Go.", PHONE, "stockage_go", 64, 128),
  torn("téléphone portable 128 Go ou bien 256 Go", PHONE, "stockage_go", 128, 256),
  torn("Un réfrigérateur de 150 ou 200 litres.", FRIDGE, "capacite_litres", 150, 200),
  torn("frigo entre 100 litres et 200 litres", FRIDGE, "capacite_litres", 100, 200),
  torn("Du riz brisé ou parfumé.", RICE, "type_riz", "brise", "parfume"),
  torn("riz étuvé ou riz brisé", RICE, "type_riz", "etuve", "brise"),
  torn("Je cherche du riz brisé, ou étuvé, 25 kg.", RICE, "type_riz", "brise", "etuve"),
  and(torn("De l'huile d'arachide raffinée ou artisanale.", OIL, "procede", "raffinee", "artisanale"), {
    finds: F.oil,
  }),
  and(torn("huile d'arachide artisanale ou raffinée, 5 litres", OIL, "procede", "raffinee", "artisanale"), {
    finds: F.oil5,
  }),
  torn("Un téléviseur 43 pouces, enfin peut-être 32 pouces.", TV, "ecran_pouces", 32, 43),
  torn("smartphone 128 Go, 64 Go ça peut aller aussi", PHONE, "stockage_go", 64, 128),
  torn("Je veux 32 pouces et 43 pouces à la fois pour ce téléviseur.", TV, "ecran_pouces", 32, 43),
  torn("Un réfrigérateur 200 litres, ou 300 litres si c'est mieux.", FRIDGE, "capacite_litres", 200, 300),

  // Against what the buyer tapped.
  resized("finalement 32 pouces", TV, "ecran_pouces", 43, 32),
  resized("Je préfère un 43 pouces.", TV, "ecran_pouces", 32, 43),
  against(
    "pas besoin de 128 Go, 64 Go suffit",
    chose(PHONE, { stockage_go: 128 }),
    { reason: "conflicting_values", key: "stockage_go" },
    { reason: "negation", key: "stockage_go" },
  ),
  resized("Plutôt 200 litres.", FRIDGE, "capacite_litres", 150, 200),
  against("en fait 300 litres", chose(FRIDGE, { capacite_litres: 200 }), {
    reason: "conflicting_values",
    key: "capacite_litres",
  }),
  against("Prends plutôt du parfumé.", chose(RICE, { type_riz: "brise" }), {
    reason: "conflicting_values",
    key: "type_riz",
  }),
  against("je veux étuvé", chose(RICE, { type_riz: "brise" }), { reason: "conflicting_values", key: "type_riz" }),
  against("De l'artisanale plutôt.", chose(OIL, { procede: "raffinee" }), {
    reason: "conflicting_values",
    key: "procede",
  }),
  against("raffinée finalement", chose(OIL, { procede: "artisanale" }), {
    reason: "conflicting_values",
    key: "procede",
  }),
  against(
    "Je le veux d'occasion.",
    { ...chose(TV), condition: "new" },
    { reason: "conflicting_values", field: "condition" },
  ),
  against("neuf finalement", { ...chose(TV), condition: "used" }, { reason: "conflicting_values", field: "condition" }),
  against(
    "Un téléphone d'occasion me suffit.",
    { ...chose(PHONE), condition: "new" },
    { reason: "conflicting_values", field: "condition" },
  ),
  against(
    "Je préfère du neuf.",
    { ...chose(FRIDGE), condition: "used" },
    { reason: "conflicting_values", field: "condition" },
  ),
  against("il m'en faut 3", { ...chose(TV), quantity: 2 }, { reason: "conflicting_values", field: "quantity" }),
  against("Plutôt 10 sacs.", { ...chose(BUILD), quantity: 5 }, { reason: "conflicting_values", field: "quantity" }),
  against("Mets 4 bidons.", { ...chose(OIL), quantity: 2 }, { reason: "conflicting_values", field: "quantity" }),
  against("20 sacs finalement", { ...chose(RICE), quantity: 10 }, { reason: "conflicting_values", field: "quantity" }),
  against("Je cherche plutôt un réfrigérateur.", chose(TV), { reason: "conflicting_values", among: [TV, FRIDGE] }),
  against("non, un téléphone portable", chose(TV), { reason: "conflicting_values", among: [TV, PHONE] }),
  against("En fait je veux un téléviseur.", chose(FRIDGE), { reason: "conflicting_values", among: [FRIDGE, TV] }),
  against("du ciment plutôt", chose(RICE), { reason: "conflicting_values", among: [RICE, BUILD] }),
  against("Je me suis trompé, c'est un ventilateur que je cherche.", chose(FRIDGE), {
    reason: "conflicting_values",
    among: [FRIDGE, HOME],
  }),
  against("smartphone plutôt", chose(TV, { ecran_pouces: 32 }), { reason: "conflicting_values", among: [TV, PHONE] }),
  against(
    "Sans Wi-Fi alors.",
    chose(TV, { wifi: true }),
    { reason: "conflicting_values", key: "wifi" },
    { reason: "negation", key: "wifi" },
  ),
  against(
    "Une seule SIM, ça ira.",
    chose(PHONE, { double_sim: true }),
    { reason: "conflicting_values", key: "double_sim" },
    { reason: "negation", key: "double_sim" },
  ),
  against(
    "pas de congélateur en fait",
    chose(FRIDGE, { congelateur: true }),
    { reason: "conflicting_values", key: "congelateur" },
    { reason: "negation", key: "congelateur" },
  ),
  against("Avec le Wi-Fi finalement.", chose(TV, { wifi: false }), { reason: "conflicting_values", key: "wifi" }),

  // Values the buyer doesn't know.
  unsure("Je cherche un téléviseur, je ne sais pas quelle taille.", TV, ["ecran_pouces"]),
  unsure("télé neuve, la taille je sais pas", TV, ["ecran_pouces"], { condition: "new" }),
  unsure("Un téléviseur, je ne connais pas les pouces.", TV, ["ecran_pouces"]),
  unsure("Un téléviseur 43 pouces, pour le Wi-Fi je ne sais pas.", TV, ["wifi"], {
    requirements: { ecran_pouces: 43 },
  }),
  unsure("Je veux un smartphone mais je ne sais pas combien de Go.", PHONE, ["stockage_go"]),
  unsure("téléphone portable, le stockage je connais pas", PHONE, ["stockage_go"]),
  unsure("Un téléphone neuf, je ne sais pas s'il faut une double SIM.", PHONE, ["double_sim"], { condition: "new" }),
  unsure("Un réfrigérateur, je ne sais pas combien de litres.", FRIDGE, ["capacite_litres"]),
  unsure("frigo avec congélateur, la capacité je ne sais pas", FRIDGE, ["capacite_litres"], {
    requirements: { congelateur: true },
  }),
  unsure("Un réfrigérateur 200 litres, congélateur ou pas, je ne sais pas.", FRIDGE, ["congelateur"], {
    requirements: { capacite_litres: 200 },
  }),
  unsure("De l'huile d'arachide, raffinée ou pas je ne sais pas.", OIL, ["procede"], { finds: F.oil }),
  unsure("De l'huile d'arachide, je ne connais pas le procédé.", OIL, ["procede"], { finds: F.oil }),
  unsure("Je cherche un téléviseur, aucune idée de la taille ni du Wi-Fi.", TV, ["ecran_pouces", "wifi"]),
  unsure("un smartphone, je n'y connais rien en stockage", PHONE, ["stockage_go"]),
  unsure("Quelle capacité pour un réfrigérateur ? Je ne sais pas.", FRIDGE, ["capacite_litres"]),

  // Nothing the catalog holds.
  nothing("Bonjour"),
  nothing("Je cherche quelque chose de bien."),
  nothing("le même que mon voisin"),
  nothing("un truc pas cher"),
  nothing("Je veux une moto."),
  nothing("Je cherche un lit deux places."),
  and(nothing("un ordinateur portable"), { orHolds: [{ category: ELECTRONICS }] }),
  and(nothing("Je cherche une machine à laver."), { orHolds: [{ category: HOME }] }),
  and(nothing("des chaussures pour enfant"), { orHolds: [{ category: CLOTHES }] }),
  nothing("une table et quatre chaises"),
  nothing("Je cherche une parcelle à Saaba."),
  nothing("un mouton pour la fête"),
  nothing("Aidez-moi."),
  and(nothing("50 000"), { orHolds: [{ max: 50_000 }] }),
  nothing("c'est pour demain"),
  and(nothing("Je cherche un vélo neuf."), { condition: "new" }),
  nothing("des médicaments contre le paludisme"),
  nothing("un groupe électrogène"),
  nothing("Je veux vendre mon salon."),
  nothing("???"),

  // A detail no schema holds: what is said is read, the detail is never turned into something else.
  ["Un téléviseur 4K de 43 pouces.", { category: TV, requirements: { ecran_pouces: 43 }, max: null }],
  ["Un téléphone rouge neuf.", { category: PHONE, condition: "new" }],
  ["Un téléviseur avec 2 prises HDMI.", { category: TV, max: null }],
  ["Un smartphone avec un bon appareil photo.", { category: PHONE }],
  ["Un réfrigérateur silencieux de 200 litres.", { category: FRIDGE, requirements: { capacite_litres: 200 } }],
  ["Un réfrigérateur blanc à deux portes.", { category: FRIDGE, may: FREEZER }],
  ["Un smartphone avec une batterie de 5000 mAh.", { category: PHONE, max: null }],
  ["Un téléviseur de 2025, 32 pouces.", { category: TV, requirements: { ecran_pouces: 32 }, max: null }],
  ["Un téléphone 5G, 128 Go.", { category: PHONE, requirements: { stockage_go: 128 }, max: null }],
  ["Un téléviseur garanti 12 mois.", { category: TV, max: null }],
  ["Du riz récolté au Burkina.", { category: [RICE, FOOD] }],
  ["Un réfrigérateur qui consomme peu.", { category: FRIDGE }],
  and(between("Je cherche un appareil d'occasion, télé ou smartphone.", TV, PHONE), { condition: "used" }),
  denied("téléviseur 43 pouces, le wifi je n'en veux pas", TV, "wifi", false, { requirements: { ecran_pouces: 43 } }),
  and(
    torn(
      "De l'huile d'arachide, raffinée, non, artisanale, enfin je ne sais plus.",
      OIL,
      "procede",
      "raffinee",
      "artisanale",
    ),
    { orHolds: [{ unknown: ["procede"] }], finds: F.oil },
  ),
  against(
    "Il me faut 6 téléphones.",
    { ...chose(PHONE), quantity: 1 },
    { reason: "conflicting_values", field: "quantity" },
  ),
  unsure("Un réfrigérateur neuf, les litres je ne sais pas.", FRIDGE, ["capacite_litres"], { condition: "new" }),
  nothing("Je cherche une bouteille de gaz."),
];

export const AMBIGUITIES: readonly EvalCase[] = family("ambiguities", "individual_search", WRITTEN);
