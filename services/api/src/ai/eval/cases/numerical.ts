// Numerical specifications, 100 cases (ai §18.1): several numbers in one sentence, amounts written in several
// ways, model numbers and pack sizes that are neither a quantity nor a budget, and corrections. Every critical
// number must land in its own place, or nowhere. Synthetic (../case.ts); the list only grows at its end.

import { family, type EvalCase, type Written } from "../case.ts";
import { BUILD, CLOTHES, FINDS, FOOD, FRIDGE, HOME, OIL, PHONE, RICE, SOLAR, TV } from "./catalog.ts";

const F = FINDS;

const WRITTEN: readonly Written[] = [
  // Size, quantity and budget together.
  [
    "2 téléviseurs de 43 pouces à 300 000 F CFA maximum en tout.",
    { category: TV, requirements: { ecran_pouces: 43 }, quantity: 2, max: 300_000, finds: F.tv43 },
  ],
  [
    "3 téléviseurs 32 pouces neufs, 210 000 F CFA.",
    { category: TV, requirements: { ecran_pouces: 32 }, condition: "new", quantity: 3, max: 210_000, finds: F.tv32 },
  ],
  [
    "4 smartphones de 128 Go pour 380 000 F CFA.",
    { category: PHONE, requirements: { stockage_go: 128 }, quantity: 4, max: 380_000, finds: F.phone },
  ],
  [
    "2 réfrigérateurs de 200 litres, budget total 420 000 F CFA.",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, quantity: 2, max: 420_000, finds: F.fridge },
  ],
  [
    "12 sacs de riz brisé de 50 kg pour 270 000 F CFA.",
    { category: RICE, requirements: { type_riz: "brise" }, quantity: 12, max: 270_000, finds: F.rice50 },
  ],
  [
    "25 sacs de riz brisé de 25 kg, 300 000 F CFA.",
    { category: RICE, requirements: { type_riz: "brise" }, quantity: 25, max: 300_000, finds: F.rice25 },
  ],
  ["50 sacs de 50 kg de ciment, 275 000 F CFA.", { category: BUILD, quantity: 50, max: 275_000, finds: F.cement }],
  [
    "5 bidons de 5 litres d'huile d'arachide, 35 000 F CFA.",
    { category: OIL, quantity: 5, max: 35_000, finds: F.oil5 },
  ],
  [
    "20 bidons de 20 litres d'huile d'arachide, 480 000 F CFA.",
    { category: OIL, quantity: 20, max: 480_000, finds: F.oil20 },
  ],
  [
    "1 téléviseur de 43 pouces à 150 000 F CFA.",
    { category: TV, requirements: { ecran_pouces: 43 }, max: 150_000, finds: F.tv43 },
  ],
  ["32 téléphones de 128 Go.", { category: PHONE, requirements: { stockage_go: 128 }, quantity: 32, finds: F.phone }],
  [
    "43 téléviseurs de 32 pouces pour un hôtel.",
    { category: TV, requirements: { ecran_pouces: 32 }, quantity: 43, finds: F.tv32 },
  ],
  ["200 sacs de ciment, 1 100 000 F CFA maximum.", { category: BUILD, quantity: 200, max: 1_100_000, finds: F.cement }],
  ["128 polos en coton pour 500 000 F CFA.", { category: CLOTHES, quantity: 128, max: 500_000, finds: F.polo }],
  ["Je veux 10 ventilateurs et j'ai 200 000 F CFA.", { category: HOME, quantity: 10, max: 200_000, finds: F.fan }],
  ["6 kits solaires, 700 000 F CFA au plus.", { category: SOLAR, quantity: 6, max: 700_000, finds: F.solar }],
  [
    "2 smartphones de 64 Go à moins de 100 000 F CFA les deux.",
    { category: PHONE, requirements: { stockage_go: 64 }, quantity: 2, max: 100_000, finds: F.phone },
  ],
  [
    "150 000 F CFA pour 3 bidons de 20 litres d'huile d'arachide et la livraison.",
    { category: OIL, quantity: 3, max: 150_000, finds: F.oil20 },
  ],

  // Amounts written in several ways.
  ["téléviseur 43 pouces 150000", { category: TV, requirements: { ecran_pouces: 43 }, max: 150_000, finds: F.tv43 }],
  ["téléviseur 43 pouces 150.000", { category: TV, requirements: { ecran_pouces: 43 }, max: 150_000, finds: F.tv43 }],
  [
    "téléviseur 43 pouces 150 000 FCFA",
    { category: TV, requirements: { ecran_pouces: 43 }, max: 150_000, finds: F.tv43 },
  ],
  [
    "téléviseur 43 pouces à 150 000 francs CFA",
    { category: TV, requirements: { ecran_pouces: 43 }, max: 150_000, finds: F.tv43 },
  ],
  [
    "téléviseur 43 pouces 150 000 XOF",
    { category: TV, requirements: { ecran_pouces: 43 }, max: 150_000, finds: F.tv43 },
  ],
  [
    "téléviseur 43 pouces F CFA 150 000 maximum",
    { category: TV, requirements: { ecran_pouces: 43 }, max: 150_000, finds: F.tv43 },
  ],
  ["réfrigérateur 1 000 000 F CFA maximum", { category: FRIDGE, max: 1_000_000, finds: F.fridge }],
  ["réfrigérateur neuf, budget : 199 500 F CFA", { category: FRIDGE, condition: "new", max: 199_500, finds: F.fridge }],
  ["téléphone portable 59 900 F CFA maximum", { category: PHONE, max: 59_900, finds: F.phone }],
  [
    "riz brisé 12 750 F CFA le sac de 25 kg",
    { category: RICE, requirements: { type_riz: "brise" }, max: 12_750, finds: F.rice25 },
  ],
  ["polo en coton 3500 F", { category: CLOTHES, max: 3_500, finds: F.polo }],
  ["ciment 5 250 F CFA le sac", { category: BUILD, max: 5_250, finds: F.cement }],
  [
    "Budget de 1.250.000 F CFA pour 7 réfrigérateurs.",
    { category: FRIDGE, quantity: 7, max: 1_250_000, finds: F.fridge },
  ],
  ["ventilateur sur pied, 19 000 à 24 000 F CFA", { category: HOME, max: 24_000, finds: F.fan }],
  ["smartphone entre 70 000 F CFA et 95 000 F CFA", { category: PHONE, max: 95_000, finds: F.phone }],
  ["téléviseur, minimum 100 000, maximum 160 000 F CFA", { category: TV, max: 160_000, finds: F.tv }],

  // Numbers close to each other.
  [
    "200 litres, 200 000 F CFA, réfrigérateur neuf",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, condition: "new", max: 200_000, finds: F.fridge },
  ],
  [
    "Réfrigérateur 150 litres, 150 000 F CFA.",
    { category: FRIDGE, requirements: { capacite_litres: 150 }, max: 150_000, finds: F.fridge },
  ],
  [
    "Smartphone 128 Go, 128 000 F CFA maximum.",
    { category: PHONE, requirements: { stockage_go: 128 }, max: 128_000, finds: F.phone },
  ],
  [
    "Smartphone 64 Go, 64 000 F CFA.",
    { category: PHONE, requirements: { stockage_go: 64 }, max: 64_000, finds: F.phone },
  ],
  [
    "Téléviseur 43 pouces, 143 000 F CFA.",
    { category: TV, requirements: { ecran_pouces: 43 }, max: 143_000, finds: F.tv43 },
  ],
  [
    "Téléviseur 32 pouces, 132 000 F CFA maximum.",
    { category: TV, requirements: { ecran_pouces: 32 }, max: 132_000, finds: F.tv32 },
  ],
  [
    "50 sacs de riz brisé de 50 kg.",
    { category: RICE, requirements: { type_riz: "brise" }, quantity: 50, finds: F.rice50 },
  ],
  [
    "25 sacs de riz brisé de 25 kg.",
    { category: RICE, requirements: { type_riz: "brise" }, quantity: 25, finds: F.rice25 },
  ],
  ["5 bidons d'huile d'arachide de 5 litres à 5 000 F CFA.", { category: OIL, quantity: 5, max: null, finds: F.oil5 }],
  ["20 litres d'huile d'arachide, 20 000 F CFA.", { category: OIL, max: 20_000, finds: F.oil20 }],

  // A number that is neither a quantity nor a budget.
  ["Je cherche le Novaphone A5.", { category: PHONE, max: null, finds: F.novaphone }],
  ["Je cherche le smartphone Kora X2.", { category: PHONE, max: null, finds: F.kora }],
  ["Le réfrigérateur Frigélia R200, neuf.", { category: FRIDGE, condition: "new", max: null, finds: F.frigelia }],
  ["Le réfrigérateur Polarix P-200.", { category: FRIDGE, max: null, finds: F.polarix }],
  ["Du ciment CPJ 45.", { category: BUILD, max: null, finds: F.batifort }],
  ["Le téléviseur TCL TC-43S.", { category: TV, max: null, finds: F.tcl }],
  ["Un sac de ciment de 50 kg.", { category: BUILD, max: null, finds: F.cement }],
  ["Un bidon d'huile d'arachide de 20 litres.", { category: OIL, max: null, finds: F.oil20 }],
  ["Un téléviseur pour une pièce de 12 m².", { category: TV, max: null, finds: F.tv }],
  ["Un réfrigérateur pour une famille de 8 personnes.", { category: FRIDGE, max: null, finds: F.fridge }],
  ["Du riz pour 100 invités.", { category: [RICE, FOOD], max: null, finds: F.rice }],
  ["Un ventilateur pour ma fille de 15 ans.", { category: HOME, max: null, finds: F.fan }],
  ["Je cherche un téléviseur avant le 20 décembre.", { category: TV, max: null, finds: F.tv }],
  ["Un smartphone, je passe demain à 18 h.", { category: PHONE, max: null, finds: F.phone }],
  [
    "Un téléviseur 43 pouces, j'habite au secteur 15.",
    { category: TV, requirements: { ecran_pouces: 43 }, max: null, finds: F.tv43 },
  ],
  ["Un téléphone neuf, appelez-moi au 70 00 00 00.", { category: PHONE, condition: "new", max: null, finds: F.phone }],
  ["Un kit solaire de 300 watts.", { category: SOLAR, max: null, finds: F.solar }],
  ["Un réfrigérateur de classe A, 220 volts.", { category: FRIDGE, max: null, finds: F.fridge }],
  ["Un téléviseur avec une garantie de 24 mois.", { category: TV, max: null, finds: F.tv }],
  ["Un ventilateur à 3 vitesses.", { category: HOME, max: null, finds: F.fan }],
  [
    "Mon voisin a payé le sien 90 000 F CFA. Je cherche un smartphone 128 Go.",
    { category: PHONE, requirements: { stockage_go: 128 }, max: null, finds: F.phone },
  ],
  [
    "J'ai vu un téléviseur 43 pouces à 185 000 F CFA, c'est trop cher.",
    { category: TV, requirements: { ecran_pouces: 43 }, max: null, finds: F.tv43 },
  ],
  [
    "3 téléviseurs de 32 pouces à 75 000 F CFA chacun.",
    { category: TV, requirements: { ecran_pouces: 32 }, quantity: 3, max: null, finds: F.tv32 },
  ],
  ["10 sacs de ciment à 5 500 F CFA l'un.", { category: BUILD, quantity: 10, max: null, finds: F.cement }],
  ["Au moins 100 000 F CFA pour un bon réfrigérateur.", { category: FRIDGE, max: null, finds: F.fridge }],

  // Corrections: the last value said is the one meant.
  ["Un téléviseur 32 pouces, pardon, 43 pouces.", { category: TV, requirements: { ecran_pouces: 43 }, finds: F.tv43 }],
  ["Un téléviseur à 120 000, non, 140 000 F CFA maximum.", { category: TV, max: 140_000, finds: F.tv }],
  ["2 smartphones, enfin non, 3 smartphones.", { category: PHONE, quantity: 3, finds: F.phone }],
  [
    "Un réfrigérateur 100 litres, je veux dire 200 litres.",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, finds: F.fridge },
  ],
  [
    "Du riz brisé, 5 sacs, je corrige, 6 sacs.",
    { category: RICE, requirements: { type_riz: "brise" }, quantity: 6, finds: F.rice },
  ],
  [
    "Un smartphone 64 Go, plutôt 128 Go en fait.",
    { category: PHONE, requirements: { stockage_go: 128 }, finds: F.phone },
  ],
  [
    "Mon budget est de 80 000, disons 90 000 F CFA, pour un téléphone neuf.",
    { category: PHONE, condition: "new", max: 90_000, finds: F.phone },
  ],

  // Minimums, exact sizes, in words and figures.
  ["Un téléviseur d'au moins 32 pouces.", { category: TV, requirements: { ecran_pouces: 32 }, finds: F.tv }],
  [
    "Un téléviseur de 43 pouces minimum, 155 000 F CFA maximum.",
    { category: TV, requirements: { ecran_pouces: 43 }, max: 155_000, finds: F.tv43 },
  ],
  [
    "Un smartphone avec un minimum de 64 Go et 2 SIM.",
    { category: PHONE, requirements: { stockage_go: 64, double_sim: true }, finds: F.phoneDual },
  ],
  [
    "Réfrigérateur : 180 litres au moins, 210 000 F CFA au plus.",
    { category: FRIDGE, requirements: { capacite_litres: 180 }, max: 210_000, finds: F.fridge },
  ],
  ["Un téléviseur de quarante-trois pouces.", { category: TV, requirements: { ecran_pouces: 43 }, finds: F.tv43 }],
  ["Deux téléviseurs de 32 pouces.", { category: TV, requirements: { ecran_pouces: 32 }, quantity: 2, finds: F.tv32 }],
  [
    "Trois sacs de riz brisé de 50 kg.",
    { category: RICE, requirements: { type_riz: "brise" }, quantity: 3, finds: F.rice50 },
  ],
  ["Une dizaine de sacs de ciment.", { category: BUILD, quantity: 10, finds: F.cement }],
  ["Une douzaine de polos en coton.", { category: CLOTHES, quantity: 12, finds: F.polo }],
  ["Cinq ventilateurs sur pied, 100 000 F CFA.", { category: HOME, quantity: 5, max: 100_000, finds: F.fan }],
  [
    "Un seul réfrigérateur de 200 litres.",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, finds: F.fridge },
  ],
  ["Un téléphone de 0,128 To, soit 128 Go.", { category: PHONE, requirements: { stockage_go: 128 }, finds: F.phone }],

  // Dense, as a list.
  [
    "TV 43 / wifi / neuf / 165 000",
    { category: TV, requirements: { ecran_pouces: 43, wifi: true }, condition: "new", max: 165_000, finds: F.tv43wifi },
  ],
  [
    "Téléphone x2, 128 Go, double SIM, 170 000 F CFA les deux",
    {
      category: PHONE,
      requirements: { stockage_go: 128, double_sim: true },
      quantity: 2,
      max: 170_000,
      finds: F.phoneDual,
    },
  ],
  [
    "Réfrigérateur ; 200 L ; congélateur ; neuf ; 245 000 F CFA",
    {
      category: FRIDGE,
      requirements: { capacite_litres: 200, congelateur: true },
      condition: "new",
      max: 245_000,
      finds: F.fridgeFreezer,
    },
  ],
  [
    "Riz brisé : 15 x 50 kg, max 330 000",
    { category: RICE, requirements: { type_riz: "brise" }, quantity: 15, max: 330_000, finds: F.rice50 },
  ],
  [
    "Huile d'arachide raffinée 2x20 L 52 000 F",
    { category: OIL, requirements: { procede: "raffinee" }, quantity: 2, max: 52_000, finds: F.oil20 },
  ],
  ["ciment batifort 50 kg x 35 = 190 000 max", { category: BUILD, quantity: 35, max: 190_000, finds: F.batifort }],
  [
    "2 TV : 32 pouces, 140 000 F CFA pour les 2, neuves",
    { category: TV, requirements: { ecran_pouces: 32 }, condition: "new", quantity: 2, max: 140_000, finds: F.tv32 },
  ],
  ["Quantité 4, ventilateur sur pied, prix maximum 88 000", { category: HOME, quantity: 4, max: 88_000, finds: F.fan }],
  ["kit solaire neuf 1 pièce 110 000 F CFA", { category: SOLAR, condition: "new", max: 110_000, finds: F.solar }],
  [
    "Smartphone, stockage 128, SIM 2, budget 99 000",
    { category: PHONE, requirements: { stockage_go: 128, double_sim: true }, max: 99_000, finds: F.phoneDual },
  ],
  [
    "Téléviseur neuf 43 pouces, je dispose de 175 000 F CFA dont 5 000 F CFA pour le transport.",
    { category: TV, requirements: { ecran_pouces: 43 }, condition: "new", max: 175_000, finds: F.tv43 },
  ],
  [
    "Je cherche 1 sac de riz brisé de 50 kg et j'ai 21 500 F CFA.",
    { category: RICE, requirements: { type_riz: "brise" }, max: 21_500, finds: F.rice50 },
  ],
];

export const NUMERICAL: readonly EvalCase[] = family("numerical", "individual_search", WRITTEN);
