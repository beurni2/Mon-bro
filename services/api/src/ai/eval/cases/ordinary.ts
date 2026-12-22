// Ordinary search, 150 cases (ai §18.1): a need as a buyer would type it, in plain French. Synthetic
// (../case.ts); a list only grows at its end.

import { family, type EvalCase, type Written } from "../case.ts";
import { BUILD, CLOTHES, FINDS, FOOD, FRIDGE, HOME, OIL, PHONE, RICE, SCENTED, SOLAR, TV } from "./catalog.ts";

const F = FINDS;

const WRITTEN: readonly Written[] = [
  // Televisions.
  [
    "Je cherche un téléviseur de 43 pouces avec wifi, maximum 150 000 F CFA.",
    { category: TV, requirements: { ecran_pouces: 43, wifi: true }, max: 150_000, finds: F.tv43wifi },
  ],
  ["Bonjour, je voudrais un téléviseur neuf.", { category: TV, condition: "new", finds: F.tv }],
  ["Un téléviseur 32 pouces pour ma chambre.", { category: TV, requirements: { ecran_pouces: 32 }, finds: F.tv32 }],
  [
    "Je veux un téléviseur 43 pouces neuf, budget 180 000 F CFA.",
    { category: TV, requirements: { ecran_pouces: 43 }, condition: "new", max: 180_000, finds: F.tv43 },
  ],
  [
    "Téléviseur 43 pouces d'occasion, je ne veux pas dépasser 90 000 F CFA.",
    { category: TV, requirements: { ecran_pouces: 43 }, condition: "used", max: 90_000, finds: F.tvUsed },
  ],
  [
    "Je cherche un téléviseur Hisense 43 pouces avec Wi-Fi.",
    { category: TV, requirements: { ecran_pouces: 43, wifi: true }, finds: F.hisense },
  ],
  ["Un téléviseur TCL de 43 pouces.", { category: TV, requirements: { ecran_pouces: 43 }, finds: F.tcl }],
  [
    "Je voudrais acheter un téléviseur Kivora 43 pouces, neuf ou d'occasion.",
    { category: TV, requirements: { ecran_pouces: 43 }, condition: "either", finds: F.kivora },
  ],
  [
    "Téléviseur Lumivo 32 pouces neuf.",
    { category: TV, requirements: { ecran_pouces: 32 }, condition: "new", finds: F.lumivo },
  ],
  [
    "Il me faut un téléviseur avec le Wi-Fi pour regarder des vidéos.",
    { category: TV, requirements: { wifi: true }, finds: F.tv43wifi },
  ],
  [
    "Je cherche 2 téléviseurs de 32 pouces pour un petit restaurant.",
    { category: TV, requirements: { ecran_pouces: 32 }, quantity: 2, finds: F.tv32 },
  ],
  [
    "Je veux un téléviseur de 43 pouces, le Wi-Fi serait un plus mais ce n'est pas obligatoire.",
    { category: TV, requirements: { ecran_pouces: 43 }, preferred: { wifi: true }, finds: F.tv43 },
  ],
  [
    "Téléviseur neuf, 32 pouces, 75 000 F CFA maximum.",
    { category: TV, requirements: { ecran_pouces: 32 }, condition: "new", max: 75_000, finds: F.tv32 },
  ],
  [
    "Je cherche un téléviseur pour le salon, au moins 43 pouces.",
    { category: TV, requirements: { ecran_pouces: 43 }, finds: F.tv43 },
  ],
  [
    "J'ai 160 000 F CFA pour un téléviseur 43 pouces avec Wi-Fi.",
    { category: TV, requirements: { ecran_pouces: 43, wifi: true }, max: 160_000, finds: F.tv43wifi },
  ],
  [
    "Un téléviseur de 55 pouces neuf, s'il vous plaît.",
    { category: TV, requirements: { ecran_pouces: 55 }, condition: "new", finds: [] },
  ],
  ["Je voudrais un téléviseur, neuf ou d'occasion.", { category: TV, condition: "either", finds: F.tv }],
  ["Je cherche un téléviseur d'occasion en bon état.", { category: TV, condition: "used", finds: F.tvUsed }],
  [
    "Je cherche un téléviseur 43 pouces, Wi-Fi obligatoire, neuf, 170 000 F CFA au plus.",
    { category: TV, requirements: { ecran_pouces: 43, wifi: true }, condition: "new", max: 170_000, finds: F.tv43wifi },
  ],
  [
    "Il me faut 4 téléviseurs de 43 pouces neufs pour une salle d'attente.",
    { category: TV, requirements: { ecran_pouces: 43 }, condition: "new", quantity: 4, finds: F.tv43 },
  ],
  [
    "Quel téléviseur de 32 pouces peut-on trouver ?",
    { category: TV, requirements: { ecran_pouces: 32 }, finds: F.tv32 },
  ],
  [
    "Je veux remplacer mon téléviseur par un 43 pouces connecté en Wi-Fi.",
    { category: TV, requirements: { ecran_pouces: 43, wifi: true }, finds: F.tv43wifi },
  ],
  [
    "Téléviseur 40 pouces ou plus, avec Wi-Fi, 200 000 F CFA maximum.",
    { category: TV, requirements: { ecran_pouces: 40, wifi: true }, max: 200_000, finds: F.tv43wifi },
  ],
  [
    "Mon budget est de 100 000 F CFA pour un téléviseur de 32 pouces.",
    { category: TV, requirements: { ecran_pouces: 32 }, max: 100_000, finds: F.tv32 },
  ],
  [
    "Je voudrais offrir un téléviseur neuf à mes parents, 43 pouces de préférence.",
    { category: TV, condition: "new", preferred: { ecran_pouces: 43 }, finds: F.tv },
  ],
  ["Un téléviseur Hisense neuf.", { category: TV, condition: "new", finds: F.hisense }],
  ["Je cherche le téléviseur Kivora KV-43W.", { category: TV, finds: F.kivora }],
  [
    "Je cherche un téléviseur 32 pouces avec Wi-Fi si possible.",
    { category: TV, requirements: { ecran_pouces: 32 }, preferred: { wifi: true }, finds: F.tv32 },
  ],
  [
    "Je suis prêt à payer jusqu'à 145 000 F CFA pour un téléviseur 43 pouces neuf.",
    { category: TV, requirements: { ecran_pouces: 43 }, condition: "new", max: 145_000, finds: F.tv43 },
  ],
  [
    "Téléviseur, 3 pièces, 32 pouces, neufs.",
    { category: TV, requirements: { ecran_pouces: 32 }, condition: "new", quantity: 3, finds: F.tv32 },
  ],

  // Phones.
  [
    "Je cherche un smartphone de 128 Go avec double SIM.",
    { category: PHONE, requirements: { stockage_go: 128, double_sim: true }, finds: F.phoneDual },
  ],
  ["Je veux un téléphone portable neuf.", { category: PHONE, condition: "new", finds: F.phone }],
  [
    "Un téléphone Android de 128 Go, maximum 95 000 F CFA.",
    { category: PHONE, requirements: { stockage_go: 128 }, max: 95_000, finds: F.phone },
  ],
  ["Je cherche un téléphone Novaphone A5.", { category: PHONE, finds: F.novaphone }],
  ["Kora X2 128 Go neuf.", { category: PHONE, requirements: { stockage_go: 128 }, condition: "new", finds: F.kora }],
  [
    "Il me faut un téléphone double SIM pour mon travail, budget 80 000 F CFA.",
    { category: PHONE, requirements: { double_sim: true }, max: 80_000, finds: F.phoneDual },
  ],
  [
    "Je voudrais un smartphone 64 Go neuf, pas plus de 60 000 F CFA.",
    { category: PHONE, requirements: { stockage_go: 64 }, condition: "new", max: 60_000, finds: F.phone },
  ],
  [
    "Smartphone 128 Go, double SIM, neuf, 110 000 F CFA maximum.",
    {
      category: PHONE,
      requirements: { stockage_go: 128, double_sim: true },
      condition: "new",
      max: 110_000,
      finds: F.phoneDual,
    },
  ],
  [
    "Je cherche 5 smartphones de 128 Go pour mon équipe.",
    { category: PHONE, requirements: { stockage_go: 128 }, quantity: 5, finds: F.phone },
  ],
  ["Je veux acheter un smartphone.", { category: PHONE, finds: F.phone }],
  ["Je cherche un téléphone de 256 Go.", { category: PHONE, requirements: { stockage_go: 256 }, finds: [] }],
  [
    "Un téléphone portable avec au moins 128 Go de stockage, double SIM de préférence.",
    { category: PHONE, requirements: { stockage_go: 128 }, preferred: { double_sim: true }, finds: F.phone },
  ],
  ["Je voudrais un smartphone Kora, 70 000 F CFA au maximum.", { category: PHONE, max: 70_000, finds: F.kora }],
  [
    "Mon fils a besoin d'un téléphone neuf, mon budget est de 50 000 F CFA.",
    { category: PHONE, condition: "new", max: 50_000, finds: F.phone },
  ],
  [
    "Je cherche un smartphone neuf avec deux SIM et 128 Go.",
    { category: PHONE, requirements: { stockage_go: 128, double_sim: true }, condition: "new", finds: F.phoneDual },
  ],
  ["Téléphone portable d'occasion.", { category: PHONE, condition: "used", finds: ["prd_seed_smartphone_128"] }],
  [
    "Je veux un Novaphone neuf avec 128 Go, je peux mettre 105 000 F CFA.",
    { category: PHONE, requirements: { stockage_go: 128 }, condition: "new", max: 105_000, finds: F.novaphone },
  ],
  [
    "Je cherche un smartphone avec beaucoup de stockage, au moins 128 Go.",
    { category: PHONE, requirements: { stockage_go: 128 }, finds: F.phone },
  ],
  [
    "2 téléphones portables double SIM, neufs.",
    { category: PHONE, requirements: { double_sim: true }, condition: "new", quantity: 2, finds: F.phoneDual },
  ],
  [
    "Je cherche un smartphone neuf entre 60 000 et 85 000 F CFA.",
    { category: PHONE, condition: "new", max: 85_000, finds: F.phone },
  ],
  ["Un téléphone Android simple pour ma mère.", { category: PHONE, finds: F.phone }],
  [
    "Je voudrais un smartphone 128 Go, la double SIM est indispensable.",
    { category: PHONE, requirements: { stockage_go: 128, double_sim: true }, finds: F.phoneDual },
  ],
  [
    "J'ai besoin d'un téléphone avec 32 Go au minimum, 45 000 F CFA maximum.",
    { category: PHONE, requirements: { stockage_go: 32 }, max: 45_000, finds: F.phone },
  ],
  ["Je recherche le smartphone Novaphone A5, neuf.", { category: PHONE, condition: "new", finds: F.novaphone }],
  [
    "Smartphone neuf ou d'occasion, 128 Go.",
    { category: PHONE, requirements: { stockage_go: 128 }, condition: "either", finds: F.phone },
  ],

  // Refrigerators.
  [
    "Je cherche un réfrigérateur de 200 litres avec congélateur.",
    { category: FRIDGE, requirements: { capacite_litres: 200, congelateur: true }, finds: F.fridgeFreezer },
  ],
  ["Un réfrigérateur neuf pour une famille.", { category: FRIDGE, condition: "new", finds: F.fridge }],
  [
    "Réfrigérateur 200 litres, 220 000 F CFA maximum.",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, max: 220_000, finds: F.fridge },
  ],
  ["Je voudrais le réfrigérateur Frigélia R200.", { category: FRIDGE, finds: F.frigelia }],
  ["Un réfrigérateur Polarix neuf.", { category: FRIDGE, condition: "new", finds: F.polarix }],
  [
    "Je cherche un réfrigérateur d'au moins 150 litres, budget 175 000 F CFA.",
    { category: FRIDGE, requirements: { capacite_litres: 150 }, max: 175_000, finds: F.fridge },
  ],
  [
    "Il me faut un réfrigérateur avec congélateur, neuf, 250 000 F CFA au plus.",
    { category: FRIDGE, requirements: { congelateur: true }, condition: "new", max: 250_000, finds: F.fridgeFreezer },
  ],
  ["Je veux un réfrigérateur de 300 litres.", { category: FRIDGE, requirements: { capacite_litres: 300 }, finds: [] }],
  [
    "Je cherche un petit réfrigérateur de 100 litres pour une chambre.",
    { category: FRIDGE, requirements: { capacite_litres: 100 }, finds: F.fridge },
  ],
  [
    "Je cherche un réfrigérateur 200 litres, un congélateur serait bien mais pas obligatoire.",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, preferred: { congelateur: true }, finds: F.fridge },
  ],
  [
    "3 réfrigérateurs neufs de 200 litres pour un hôtel.",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, condition: "new", quantity: 3, finds: F.fridge },
  ],
  [
    "Je dispose de 190 000 F CFA pour un réfrigérateur neuf.",
    { category: FRIDGE, condition: "new", max: 190_000, finds: F.fridge },
  ],
  [
    "Je cherche un réfrigérateur d'occasion de 200 litres.",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, condition: "used", finds: ["prd_seed_frigo_200"] },
  ],
  [
    "Quel réfrigérateur avec congélateur est disponible ?",
    { category: FRIDGE, requirements: { congelateur: true }, finds: F.fridgeFreezer },
  ],
  [
    "Je veux un réfrigérateur combiné 200 litres neuf.",
    {
      category: FRIDGE,
      requirements: { capacite_litres: 200, congelateur: true },
      condition: "new",
      finds: F.fridgeFreezer,
    },
  ],
  [
    "Réfrigérateur, 200 litres, avec congélateur, neuf, maximum 240 000 F CFA.",
    {
      category: FRIDGE,
      requirements: { capacite_litres: 200, congelateur: true },
      condition: "new",
      max: 240_000,
      finds: F.fridgeFreezer,
    },
  ],
  ["J'aimerais acheter un réfrigérateur.", { category: FRIDGE, finds: F.fridge }],
  [
    "Je cherche un réfrigérateur pour mon commerce, au minimum 200 litres.",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, finds: F.fridge },
  ],
  [
    "Un réfrigérateur neuf ou d'occasion, 130 000 F CFA maximum.",
    { category: FRIDGE, condition: "either", max: 130_000, finds: F.fridge },
  ],

  // Rice.
  [
    "Je cherche du riz brisé en sac de 50 kg.",
    { category: RICE, requirements: { type_riz: "brise" }, finds: F.rice50 },
  ],
  [
    "Je voudrais un sac de riz brisé de 25 kg.",
    { category: RICE, requirements: { type_riz: "brise" }, finds: F.rice25 },
  ],
  [
    "Il me faut 10 sacs de riz brisé de 50 kg pour un mariage.",
    { category: RICE, requirements: { type_riz: "brise" }, quantity: 10, finds: F.rice50 },
  ],
  [
    "Du riz brisé Grain d'Or, sac de 25 kg, 13 500 F CFA maximum.",
    { category: RICE, requirements: { type_riz: "brise" }, max: 13_500, finds: F.grainDor },
  ],
  [
    "Je cherche du riz parfumé Marque du Marché, 25 kg.",
    {
      category: [FOOD, RICE],
      may: { requirements: { type_riz: ["parfume"] } },
      finds: F.riceMarked,
    },
  ],
  ["Je veux acheter du riz.", { category: [RICE, FOOD], finds: F.rice }],
  [
    "2 sacs de riz brisé de 25 kg, 28 000 F CFA au total.",
    { category: RICE, requirements: { type_riz: "brise" }, quantity: 2, max: 28_000, finds: F.rice25 },
  ],
  [
    "Je cherche du riz brisé pour ma cantine, 5 sacs de 50 kg.",
    { category: RICE, requirements: { type_riz: "brise" }, quantity: 5, finds: F.rice50 },
  ],
  ["Un sac de riz brisé.", { category: RICE, requirements: { type_riz: "brise" }, finds: F.rice }],
  [
    "Riz brisé 50 kg, mon budget est de 24 000 F CFA.",
    { category: RICE, requirements: { type_riz: "brise" }, max: 24_000, finds: F.rice50 },
  ],
  ["Je cherche 3 sacs de riz parfumé de 25 kg.", { ...SCENTED, quantity: 3 }],
  [
    "Je voudrais 20 sacs de riz brisé de 25 kg, maximum 260 000 F CFA pour le tout.",
    { category: RICE, requirements: { type_riz: "brise" }, quantity: 20, max: 260_000, finds: F.rice25 },
  ],
  [
    "Du riz brisé s'il vous plaît, 15 000 F CFA pour 25 kg.",
    { category: RICE, requirements: { type_riz: "brise" }, max: 15_000, finds: F.rice25 },
  ],
  ["Je cherche un sac de riz de 50 kg.", { category: [RICE, FOOD], finds: F.rice50 }],
  ["Riz brisé Grain d'Or.", { category: RICE, requirements: { type_riz: "brise" }, finds: F.grainDor }],

  // Oils.
  [
    "Je cherche de l'huile d'arachide raffinée, bidon de 20 litres.",
    { category: OIL, requirements: { procede: "raffinee" }, finds: F.oil20 },
  ],
  ["Un bidon de 5 litres d'huile d'arachide.", { category: OIL, finds: F.oil5 }],
  [
    "4 bidons d'huile d'arachide de 5 litres, 30 000 F CFA maximum.",
    { category: OIL, quantity: 4, max: 30_000, finds: F.oil5 },
  ],
  ["Je voudrais de l'huile végétale, 5 litres.", { category: [FOOD, OIL], finds: F.oilVegetable }],
  ["Je cherche de l'huile alimentaire.", { category: [OIL, FOOD], finds: [...F.oil, ...F.oilVegetable] }],
  [
    "Je cherche de l'huile d'arachide artisanale.",
    { category: OIL, requirements: { procede: "artisanale" }, finds: ["prd_seed_huile_arachide"] },
  ],
  [
    "Huile d'arachide raffinée, 20 litres, budget de 26 000 F CFA.",
    { category: OIL, requirements: { procede: "raffinee" }, max: 26_000, finds: F.oil20 },
  ],
  [
    "Il me faut 6 bidons de 20 litres d'huile d'arachide pour mon restaurant.",
    { category: OIL, quantity: 6, finds: F.oil20 },
  ],
  [
    "Je veux de l'huile d'arachide, raffinée si possible.",
    { category: OIL, preferred: { procede: "raffinee" }, finds: F.oil },
  ],
  ["De l'huile d'arachide pour la cuisine.", { category: OIL, finds: F.oil }],
  ["3 bidons d'huile végétale de 5 litres.", { category: [FOOD, OIL], quantity: 3, finds: F.oilVegetable }],
  [
    "Huile d'arachide raffinée en bidon de 5 litres, 7 000 F CFA au plus.",
    { category: OIL, requirements: { procede: "raffinee" }, max: 7_000, finds: F.oil5 },
  ],

  // Building materials, home, solar, clothes: categories with no attribute.
  ["Je cherche du ciment Bâtifort.", { category: BUILD, finds: F.batifort }],
  ["Il me faut 50 sacs de ciment de 50 kg.", { category: BUILD, quantity: 50, finds: F.cement }],
  [
    "100 sacs de ciment, maximum 550 000 F CFA pour tout.",
    { category: BUILD, quantity: 100, max: 550_000, finds: F.cement },
  ],
  ["Du ciment gris pour un mur.", { category: BUILD, finds: F.cement }],
  ["Je voudrais du ciment CPJ 45, 20 sacs.", { category: BUILD, quantity: 20, finds: F.batifort }],
  ["Je construis une maison, je cherche du ciment.", { category: BUILD, finds: F.cement }],
  ["Ciment en sac de 50 kg, 6 000 F CFA le sac au maximum.", { category: BUILD, max: 6_000, finds: F.cement }],
  ["Je cherche un ventilateur sur pied.", { category: HOME, finds: F.fan }],
  ["Un ventilateur neuf, 25 000 F CFA maximum.", { category: HOME, condition: "new", max: 25_000, finds: F.fan }],
  ["Je voudrais 3 ventilateurs sur pied pour une classe.", { category: HOME, quantity: 3, finds: F.fan }],
  ["Ventilateur sur pied neuf.", { category: HOME, condition: "new", finds: F.fan }],
  ["J'ai besoin d'un ventilateur, mon budget est de 18 000 F CFA.", { category: HOME, max: 18_000, finds: F.fan }],
  ["Je cherche un kit solaire pour la maison.", { category: SOLAR, finds: F.solar }],
  [
    "Un kit solaire neuf, 120 000 F CFA au maximum.",
    { category: SOLAR, condition: "new", max: 120_000, finds: F.solar },
  ],
  ["2 kits solaires pour le village.", { category: SOLAR, quantity: 2, finds: F.solar }],
  ["Je veux un kit solaire pour l'éclairage.", { category: SOLAR, finds: F.solar }],
  ["Je cherche un polo en coton taille M.", { category: CLOTHES, finds: F.polo }],
  ["Des polos en coton, 12 pièces.", { category: CLOTHES, quantity: 12, finds: F.polo }],
  ["Un polo en coton neuf, 5 000 F CFA maximum.", { category: CLOTHES, condition: "new", max: 5_000, finds: F.polo }],
  ["Je voudrais 30 polos en coton pour une association.", { category: CLOTHES, quantity: 30, finds: F.polo }],

  // Longer needs, with what surrounds them.
  [
    "Bonsoir, je viens d'emménager à Ouagadougou et je cherche un réfrigérateur neuf de 200 litres. Mon budget est de 230 000 F CFA.",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, condition: "new", max: 230_000, finds: F.fridge },
  ],
  [
    "Mon téléviseur est tombé en panne hier. J'en voudrais un neuf de 43 pouces avec Wi-Fi.",
    { category: TV, requirements: { ecran_pouces: 43, wifi: true }, condition: "new", finds: F.tv43wifi },
  ],
  [
    "Pour l'anniversaire de ma sœur, je cherche un smartphone neuf, 128 Go, à 100 000 F CFA maximum.",
    { category: PHONE, requirements: { stockage_go: 128 }, condition: "new", max: 100_000, finds: F.phone },
  ],
  [
    "Nous organisons un baptême et il nous faut 8 sacs de riz brisé de 50 kg.",
    { category: RICE, requirements: { type_riz: "brise" }, quantity: 8, finds: F.rice50 },
  ],
  [
    "Je tiens un maquis et je veux un réfrigérateur avec congélateur, neuf ou d'occasion.",
    { category: FRIDGE, requirements: { congelateur: true }, condition: "either", finds: F.fridgeFreezer },
  ],
  [
    "Je veux suivre les matchs, donc un téléviseur d'au moins 43 pouces, à 155 000 F CFA maximum.",
    { category: TV, requirements: { ecran_pouces: 43 }, max: 155_000, finds: F.tv43 },
  ],
  [
    "Pour mon atelier de couture, il me faut un ventilateur sur pied neuf.",
    { category: HOME, condition: "new", finds: F.fan },
  ],
  [
    "Je prépare la rentrée et je cherche un téléphone neuf avec double SIM à moins de 65 000 F CFA.",
    { category: PHONE, requirements: { double_sim: true }, condition: "new", max: 65_000, finds: F.phoneDual },
  ],
  [
    "On coupe souvent le courant chez nous, je cherche un kit solaire à 90 000 F CFA au plus.",
    { category: SOLAR, max: 90_000, finds: F.solar },
  ],
  [
    "Je finis la clôture de ma parcelle et il me manque 15 sacs de ciment.",
    { category: BUILD, quantity: 15, finds: F.cement },
  ],
  [
    "Je cuisine beaucoup pour vendre : 2 bidons de 20 litres d'huile d'arachide raffinée.",
    { category: OIL, requirements: { procede: "raffinee" }, quantity: 2, finds: F.oil20 },
  ],
  [
    "C'est pour un bureau de 6 personnes : un téléviseur 43 pouces neuf avec Wi-Fi.",
    { category: TV, requirements: { ecran_pouces: 43, wifi: true }, condition: "new", finds: F.tv43wifi },
  ],
  ["J'habite près du marché, je cherche un téléphone Kora neuf.", { category: PHONE, condition: "new", finds: F.kora }],
  [
    "Je voudrais comparer avant d'acheter : un réfrigérateur de 200 litres, neuf.",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, condition: "new", finds: F.fridge },
  ],
  [
    "Ma grand-mère regarde les informations tous les soirs, un téléviseur 32 pouces lui suffit.",
    { category: TV, requirements: { ecran_pouces: 32 }, finds: F.tv32 },
  ],
  [
    "Je cherche un smartphone 128 Go pour prendre des photos de mes articles, neuf ou d'occasion, 90 000 F CFA maximum.",
    { category: PHONE, requirements: { stockage_go: 128 }, condition: "either", max: 90_000, finds: F.phone },
  ],
  [
    "Il nous faut du riz brisé pour un mois, 4 sacs de 25 kg, avec 54 000 F CFA.",
    { category: RICE, requirements: { type_riz: "brise" }, quantity: 4, max: 54_000, finds: F.rice25 },
  ],
  [
    "Je cherche un téléviseur Lumivo pour la chambre de mon fils, 70 000 F CFA maximum.",
    { category: TV, max: 70_000, finds: F.lumivo },
  ],
  [
    "Je voudrais un réfrigérateur Frigélia neuf avec congélateur, 235 000 F CFA au plus.",
    { category: FRIDGE, requirements: { congelateur: true }, condition: "new", max: 235_000, finds: F.frigelia },
  ],
  [
    "Notre école a besoin de 25 polos en coton, 100 000 F CFA en tout.",
    { category: CLOTHES, quantity: 25, max: 100_000, finds: F.polo },
  ],
  ["Bonjour, avez-vous des réfrigérateurs neufs ?", { category: FRIDGE, condition: "new", finds: F.fridge }],
  [
    "Je cherche un téléphone portable de 128 Go neuf pour ma femme, elle utilise deux SIM.",
    { category: PHONE, requirements: { stockage_go: 128, double_sim: true }, condition: "new", finds: F.phoneDual },
  ],
  [
    "Je cherche un téléviseur pas trop grand, 32 pouces, neuf, avec 85 000 F CFA.",
    { category: TV, requirements: { ecran_pouces: 32 }, condition: "new", max: 85_000, finds: F.tv32 },
  ],
  ["Où trouver de l'huile d'arachide en bidon de 20 litres ?", { category: OIL, finds: F.oil20 }],
  [
    "Je voudrais 7 ventilateurs sur pied neufs, 160 000 F CFA pour l'ensemble.",
    { category: HOME, condition: "new", quantity: 7, max: 160_000, finds: F.fan },
  ],
  [
    "Un smartphone Kora de 128 Go, neuf, 88 000 F CFA maximum.",
    { category: PHONE, requirements: { stockage_go: 128 }, condition: "new", max: 88_000, finds: F.kora },
  ],
  [
    "Je veux un réfrigérateur Polarix de 200 litres.",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, finds: F.polarix },
  ],
  ["Un polo en coton pour homme, neuf.", { category: CLOTHES, condition: "new", finds: F.polo }],
  ["Je cherche un kit solaire neuf ou d'occasion.", { category: SOLAR, condition: "either", finds: F.solar }],
];

export const ORDINARY: readonly EvalCase[] = family("ordinary_search", "individual_search", WRITTEN);
