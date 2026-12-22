// Local vocabulary, 150 cases (ai §18.1): the same needs in everyday words, abbreviations, missing accents
// and spelling mistakes, as typed on a phone. Synthetic (../case.ts), so only a guess at how people in
// Ouagadougou write: FQ62's consented samples say. A list only grows at its end.

import { family, type EvalCase, type Written } from "../case.ts";
import {
  BUILD,
  CLOTHES,
  ELECTRONICS,
  FINDS,
  FOOD,
  FRIDGE,
  HOME,
  OIL,
  PHONE,
  RICE,
  SCENTED,
  SOLAR,
  TV,
  WIFI,
} from "./catalog.ts";

const F = FINDS;

const WRITTEN: readonly Written[] = [
  // Televisions.
  ["je cherche une télé", { category: TV, finds: F.tv }],
  ["tele 43 pouces", { category: TV, requirements: { ecran_pouces: 43 }, finds: F.tv43 }],
  [
    "je veux une tele 32 pouce neuve",
    { category: TV, requirements: { ecran_pouces: 32 }, condition: "new", finds: F.tv32 },
  ],
  [
    "télé wifi 43 max 150000",
    { category: TV, requirements: { ecran_pouces: 43, wifi: true }, max: 150_000, finds: F.tv43wifi },
  ],
  [
    "smart tv 43 pouces",
    { category: [TV, ELECTRONICS], requirements: { ecran_pouces: 43 }, finds: F.smartTv, may: WIFI },
  ],
  ["tv ecran plat 32p", { category: TV, requirements: { ecran_pouces: 32 }, finds: F.tv32 }],
  ["bsr je cherche tv 43 pouces svp", { category: TV, requirements: { ecran_pouces: 43 }, finds: F.tv43 }],
  [
    "une télé d'occase 43 pouces",
    { category: TV, requirements: { ecran_pouces: 43 }, condition: "used", finds: F.tvUsed },
  ],
  ["télévision neuve 43 pouces", { category: TV, requirements: { ecran_pouces: 43 }, condition: "new", finds: F.tv43 }],
  [
    "televiseur 43 pouces wi fi 160 000 f",
    { category: TV, requirements: { ecran_pouces: 43, wifi: true }, max: 160_000, finds: F.tv43wifi },
  ],
  [
    "je veux une télé connectée 43 pouces",
    { category: TV, requirements: { ecran_pouces: 43 }, finds: F.tv43, may: WIFI },
  ],
  [
    "télé France au revoir 43 pouces",
    { category: TV, requirements: { ecran_pouces: 43 }, condition: "used", finds: F.tvUsed },
  ],
  ["téléviseur 43'' avec le wifi", { category: TV, requirements: { ecran_pouces: 43, wifi: true }, finds: F.tv43wifi }],
  [
    "2 télés 32 pouces pour mon maquis",
    { category: TV, requirements: { ecran_pouces: 32 }, quantity: 2, finds: F.tv32 },
  ],
  ["jveux une tele hisense", { category: TV, finds: F.hisense }],
  ["tele tcl 43", { category: TV, requirements: { ecran_pouces: 43 }, finds: F.tcl }],
  [
    "une petite télé pour la chambre, 32 pouces, 70.000 F",
    { category: TV, requirements: { ecran_pouces: 32 }, max: 70_000, finds: F.tv32 },
  ],
  ["télé deuxième main", { category: TV, condition: "used", finds: F.tvUsed }],
  ["grande télé 43 pouces mini", { category: TV, requirements: { ecran_pouces: 43 }, finds: F.tv43 }],
  [
    "écran plat 43 pouces neuf 175000 fcfa",
    { category: TV, requirements: { ecran_pouces: 43 }, condition: "new", max: 175_000, finds: F.tv43 },
  ],
  ["télé avec wifi pour youtube", { category: TV, requirements: { wifi: true }, finds: F.tv43wifi }],
  [
    "bonjour la famille je cherche tele 43 neuve carton",
    { category: TV, requirements: { ecran_pouces: 43 }, condition: "new", finds: F.tv43 },
  ],
  [
    "télé kivora venant 43 pouces",
    { category: TV, requirements: { ecran_pouces: 43 }, condition: "used", finds: F.kivora },
  ],
  ["tv lumivo 32", { category: TV, requirements: { ecran_pouces: 32 }, finds: F.lumivo }],
  ["poste téléviseur 32 pouces", { category: TV, requirements: { ecran_pouces: 32 }, finds: F.tv32 }],
  ["télévizeur 43 pouces wifi", { category: TV, requirements: { ecran_pouces: 43, wifi: true }, finds: F.tv43wifi }],
  [
    "je cherche télé 43 pouces jai 140000",
    { category: TV, requirements: { ecran_pouces: 43 }, max: 140_000, finds: F.tv43 },
  ],
  ["télé neuve pas plus de 80000f", { category: TV, condition: "new", max: 80_000, finds: F.tv }],
  ["il me faut une télé au moins 40 pouces", { category: TV, requirements: { ecran_pouces: 40 }, finds: F.tv43 }],
  ["télé, wifi obligé, 43", { category: TV, requirements: { ecran_pouces: 43, wifi: true }, finds: F.tv43wifi }],

  // Phones.
  ["je cherche un tel android 128 giga", { category: PHONE, requirements: { stockage_go: 128 }, finds: F.phone }],
  ["portable double puce", { category: PHONE, requirements: { double_sim: true }, finds: F.phoneDual }],
  [
    "un smartphone deux puces 128go",
    { category: PHONE, requirements: { stockage_go: 128, double_sim: true }, finds: F.phoneDual },
  ],
  ["telephone neuf 60000f max", { category: PHONE, condition: "new", max: 60_000, finds: F.phone }],
  ["cellulaire android", { category: PHONE, finds: F.phone }],
  ["tel novaphone a5", { category: PHONE, finds: F.novaphone }],
  ["je veu un telefone portable", { category: PHONE, finds: F.phone }],
  [
    "portable 128 go neuf dans son carton",
    { category: PHONE, requirements: { stockage_go: 128 }, condition: "new", finds: F.phone },
  ],
  [
    "smartphone 2 sim 128 gb",
    { category: PHONE, requirements: { stockage_go: 128, double_sim: true }, finds: F.phoneDual },
  ],
  [
    "téléphone tactile 64 go 45 000 cfa",
    { category: PHONE, requirements: { stockage_go: 64 }, max: 45_000, finds: F.phone },
  ],
  [
    "bjr je cherche portable d'occasion propre",
    { category: PHONE, condition: "used", finds: ["prd_seed_smartphone_128"] },
  ],
  ["mon petit veut un android, 55 000 f grand max", { category: PHONE, max: 55_000, finds: F.phone }],
  ["kora x2 c'est combien", { category: PHONE, finds: F.kora }],
  [
    "un bon téléphone avec 128 giga de mémoire",
    { category: PHONE, requirements: { stockage_go: 128 }, finds: F.phone },
  ],
  [
    "tel portable 2 puces neuf",
    { category: PHONE, requirements: { double_sim: true }, condition: "new", finds: F.phoneDual },
  ],
  ["smartfone 128", { category: PHONE, requirements: { stockage_go: 128 }, finds: F.phone }],
  [
    "je cherche 3 portables pour la boutique, double sim",
    { category: PHONE, requirements: { double_sim: true }, quantity: 3, finds: F.phoneDual },
  ],
  ["telephone android simple 40000", { category: PHONE, max: 40_000, finds: F.phone }],
  ["un portable avec deux cartes sim", { category: PHONE, requirements: { double_sim: true }, finds: F.phoneDual }],
  [
    "phone android 128 go neuf",
    { category: PHONE, requirements: { stockage_go: 128 }, condition: "new", finds: F.phone },
  ],
  ["tél neuf pour maman, facile", { category: PHONE, condition: "new", finds: F.phone }],
  [
    "portable reconditionné 128 go",
    { category: PHONE, requirements: { stockage_go: 128 }, condition: "used", finds: ["prd_seed_smartphone_128"] },
  ],
  ["je veux novaphone neuf 100000 maxi", { category: PHONE, condition: "new", max: 100_000, finds: F.novaphone }],
  [
    "android double sim 128go moins de 90 000",
    { category: PHONE, requirements: { stockage_go: 128, double_sim: true }, max: 90_000, finds: F.phoneDual },
  ],
  ["g besoin d1 telephone neuf", { category: PHONE, condition: "new", finds: F.phone }],
  [
    "téléphone 128 giga 2 puces, je mets 85000",
    { category: PHONE, requirements: { stockage_go: 128, double_sim: true }, max: 85_000, finds: F.phoneDual },
  ],

  // Refrigerators.
  ["je cherche un frigo", { category: FRIDGE, finds: F.fridge }],
  [
    "frigo 200 l avec congelo",
    { category: FRIDGE, requirements: { capacite_litres: 200, congelateur: true }, finds: F.fridgeFreezer },
  ],
  [
    "un frigo neuf 200 litres 210000 max",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, condition: "new", max: 210_000, finds: F.fridge },
  ],
  ["frigidaire neuf", { category: FRIDGE, condition: "new", finds: F.fridge }],
  ["frigo combiné", { category: FRIDGE, requirements: { congelateur: true }, finds: F.fridgeFreezer }],
  ["refrigerateur 200l", { category: FRIDGE, requirements: { capacite_litres: 200 }, finds: F.fridge }],
  ["frigo venant de France", { category: FRIDGE, finds: ["prd_seed_frigo_200"], may: { condition: "used" } }],
  ["je veux un frigo pour vendre du bissap", { category: FRIDGE, finds: F.fridge }],
  ["petit frigo 100 litres pas cher", { category: FRIDGE, requirements: { capacite_litres: 100 }, finds: F.fridge }],
  ["frigo d'occasion 80 000f max", { category: FRIDGE, condition: "used", max: 80_000, finds: ["prd_seed_frigo_200"] }],
  ["2 frigos pour le bar", { category: FRIDGE, quantity: 2, finds: F.fridge }],
  ["frigo frigelia", { category: FRIDGE, finds: F.frigelia }],
  ["polarix frigo 200", { category: FRIDGE, requirements: { capacite_litres: 200 }, finds: F.polarix }],
  [
    "un réfrigérateur qui fait aussi congélateur",
    { category: FRIDGE, requirements: { congelateur: true }, finds: F.fridgeFreezer },
  ],
  [
    "frijo neuf 200 litre",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, condition: "new", finds: F.fridge },
  ],
  [
    "frigo avec partie congelateur neuf 230.000",
    { category: FRIDGE, requirements: { congelateur: true }, condition: "new", max: 230_000, finds: F.fridgeFreezer },
  ],
  ["frigo bas prix au plus 150 000 fr", { category: FRIDGE, max: 150_000, finds: F.fridge }],
  ["un frigo de 150 litres ou plus", { category: FRIDGE, requirements: { capacite_litres: 150 }, finds: F.fridge }],
  ["je cherche frigo première main", { category: FRIDGE, finds: F.fridge, may: { condition: "new" } }],
  [
    "frigo deuxieme main 200 litres",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, condition: "used", finds: ["prd_seed_frigo_200"] },
  ],

  // Rice.
  ["riz brise 50kg", { category: RICE, requirements: { type_riz: "brise" }, finds: F.rice50 }],
  ["un sac de riz", { category: [RICE, FOOD], finds: F.rice }],
  ["sac de riz brisé 25", { category: RICE, requirements: { type_riz: "brise" }, finds: F.rice25 }],
  ["riz cassé 50 kilos", { category: RICE, requirements: { type_riz: "brise" }, finds: F.rice50 }],
  ["du riz pour la fête, 6 sacs de 50 kilos", { category: [RICE, FOOD], quantity: 6, finds: F.rice50 }],
  ["riz parfumé 25kg", SCENTED],
  ["riz brisure 25 kg", { category: RICE, requirements: { type_riz: "brise" }, finds: F.rice25 }],
  [
    "2 sacs riz brisé 45 000 f",
    { category: RICE, requirements: { type_riz: "brise" }, quantity: 2, max: 45_000, finds: F.rice },
  ],
  ["riz qui sent bon 25 kg", SCENTED],
  ["grain d'or 25 kg", { category: RICE, finds: F.grainDor }],
  ["je cherche riz en gros, 30 sacs de 50kg", { category: [RICE, FOOD], quantity: 30, finds: F.rice50 }],
  ["riz brisé pour resto 5 sac", { category: RICE, requirements: { type_riz: "brise" }, quantity: 5, finds: F.rice }],
  [
    "un sac de riz brisé moins de 23000",
    { category: RICE, requirements: { type_riz: "brise" }, max: 23_000, finds: F.rice },
  ],
  ["sac de 25 de riz brisé", { category: RICE, requirements: { type_riz: "brise" }, finds: F.rice25 }],

  // Oils.
  ["huile arachide 20l", { category: OIL, finds: F.oil20 }],
  ["bidon d'huile 20 litres", { category: [OIL, FOOD], finds: F.oil20 }],
  ["huile de table 5 litres", { category: [FOOD, OIL], finds: [...F.oilVegetable, ...F.oil5] }],
  [
    "huile d'arachide du village",
    { category: OIL, requirements: { procede: "artisanale" }, finds: ["prd_seed_huile_arachide"] },
  ],
  ["huile arachide raffiné bidon 5l", { category: OIL, requirements: { procede: "raffinee" }, finds: F.oil5 }],
  ["3 bidons huile arachide 20 l", { category: OIL, quantity: 3, finds: F.oil20 }],
  ["huile vegetale 5l 6000f", { category: [FOOD, OIL], max: 6_000, finds: F.oilVegetable }],
  ["je cherche de l'huile pour cuisiner", { category: [OIL, FOOD], finds: [...F.oil, ...F.oilVegetable] }],
  [
    "huile d'arachide faite maison",
    { category: OIL, requirements: { procede: "artisanale" }, finds: ["prd_seed_huile_arachide"] },
  ],
  ["huil darachide 5 litres", { category: OIL, finds: F.oil5 }],

  // Building, home, solar, clothes.
  ["ciment 50kg", { category: BUILD, finds: F.cement }],
  ["un voyage de ciment, 60 sacs", { category: BUILD, quantity: 60, finds: F.cement }],
  ["10 paquets de ciment", { category: BUILD, quantity: 10, finds: F.cement }],
  ["ciment batifort 45", { category: BUILD, finds: F.batifort }],
  ["je construis, il me faut ciment 40 sacs", { category: BUILD, quantity: 40, finds: F.cement }],
  ["siment gris", { category: BUILD, finds: F.cement }],
  ["ventilo sur pied", { category: HOME, finds: F.fan }],
  ["ventilateur debout", { category: HOME, finds: F.fan }],
  ["ventilo neuf 20 000f", { category: HOME, condition: "new", max: 20_000, finds: F.fan }],
  ["ventilateur pour la chaleur la", { category: HOME, finds: F.fan }],
  ["2 ventilos", { category: HOME, quantity: 2, finds: F.fan }],
  ["plaque solaire kit complet", { category: SOLAR, finds: F.solar }],
  ["kit solaire maison 100000", { category: SOLAR, max: 100_000, finds: F.solar }],
  ["panneau solaire avec batterie", { category: SOLAR, finds: F.solar }],
  ["solaire pour éclairer la cour", { category: SOLAR, finds: F.solar }],
  ["polo homme taille M", { category: CLOTHES, finds: F.polo }],
  ["polos coton 15 pieces", { category: CLOTHES, quantity: 15, finds: F.polo }],
  ["polo coton M", { category: CLOTHES, finds: F.polo }],
  ["polo neuf 4000f", { category: CLOTHES, condition: "new", max: 4_000, finds: F.polo }],
  ["polo yougou-yougou", { category: CLOTHES, condition: "used", finds: ["prd_polo_coton_m"] }],

  // Longer, still everyday words.
  [
    "Bonjour chef, je cherche une bonne télé 43 pouces avec wifi, j'ai 145 000.",
    { category: TV, requirements: { ecran_pouces: 43, wifi: true }, max: 145_000, finds: F.tv43wifi },
  ],
  [
    "Mon frigo est gâté, il me faut un autre, neuf, 200 litres.",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, condition: "new", finds: F.fridge },
  ],
  [
    "On m'a volé mon portable, je veux un android neuf 128 giga.",
    { category: PHONE, requirements: { stockage_go: 128 }, condition: "new", finds: F.phone },
  ],
  ["Y'a coupure tout le temps, je veux un kit solaire.", { category: SOLAR, finds: F.solar }],
  [
    "Je veux télé pour regarder le foot, 43 pouces, neuve, 170000 dernier prix.",
    { category: TV, requirements: { ecran_pouces: 43 }, condition: "new", max: 170_000, finds: F.tv43 },
  ],
  [
    "Ma femme vend des jus, elle cherche un frigo d'occasion avec congélateur.",
    { category: FRIDGE, requirements: { congelateur: true }, condition: "used", finds: ["prd_seed_frigo_200"] },
  ],
  ["Il me faut vite fait 12 sacs de ciment pour demain.", { category: BUILD, quantity: 12, finds: F.cement }],
  ["Pour le doua il faut 4 sacs de riz de 50 kg.", { category: [RICE, FOOD], quantity: 4, finds: F.rice50 }],
  [
    "Je suis étudiant, je cherche petit portable neuf à 35 000 max.",
    { category: PHONE, condition: "new", max: 35_000, finds: F.phone },
  ],
  [
    "Donne-moi une télé 32 pouces neuve et pas chère.",
    { category: TV, requirements: { ecran_pouces: 32 }, condition: "new", finds: F.tv32 },
  ],
  ["Je cherche un ventilo pour mon salon de coiffure, 22 000 F.", { category: HOME, max: 22_000, finds: F.fan }],
  [
    "Le vieux veut un téléphone double puce pour ses deux numéros.",
    { category: PHONE, requirements: { double_sim: true }, finds: F.phoneDual },
  ],
  [
    "Nous on veut huile d'arachide raffinée 20 litres pour les beignets.",
    { category: OIL, requirements: { procede: "raffinee" }, finds: F.oil20 },
  ],
  [
    "C'est pour ouvrir un kiosque, je cherche télé 32 et rien d'autre.",
    { category: TV, requirements: { ecran_pouces: 32 }, finds: F.tv32 },
  ],
  [
    "Je veux un frigo neuf, pas une occasion, 200 litres.",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, condition: "new", finds: F.fridge },
  ],
  [
    "svp portable neuf 128go puce double budget 95000 cfa",
    {
      category: PHONE,
      requirements: { stockage_go: 128, double_sim: true },
      condition: "new",
      max: 95_000,
      finds: F.phoneDual,
    },
  ],

  // Amounts as people write them.
  ["télé 43 pouces 150 mille", { category: TV, requirements: { ecran_pouces: 43 }, max: 150_000, finds: F.tv43 }],
  ["portable neuf 60k", { category: PHONE, condition: "new", max: 60_000, finds: F.phone }],
  [
    "frigo 200 litres, 200 mille maximum",
    { category: FRIDGE, requirements: { capacite_litres: 200 }, max: 200_000, finds: F.fridge },
  ],
  ["ventilo 15 mil francs", { category: HOME, max: 15_000, finds: F.fan }],
  ["kit solaire 95 mille f", { category: SOLAR, max: 95_000, finds: F.solar }],
  ["je mets 80 mille sur un smartphone", { category: PHONE, max: 80_000, finds: F.phone }],
  ["télé 32 pouces budget 70k", { category: TV, requirements: { ecran_pouces: 32 }, max: 70_000, finds: F.tv32 }],
  [
    "riz brisé 22 mille le sac de 50",
    { category: RICE, requirements: { type_riz: "brise" }, max: 22_000, finds: F.rice50 },
  ],
  ["frigo neuf 180.000 francs cfa", { category: FRIDGE, condition: "new", max: 180_000, finds: F.fridge }],
  ["tel android 50.000f", { category: PHONE, max: 50_000, finds: F.phone }],
  ["ciment 30 sacs 160.000", { category: BUILD, quantity: 30, max: 160_000, finds: F.cement }],
  [
    "télé 43 wifi 150.000 F pas plus",
    { category: TV, requirements: { ecran_pouces: 43, wifi: true }, max: 150_000, finds: F.tv43wifi },
  ],
  ["huile arachide 20 litres 25000fcfa", { category: OIL, max: 25_000, finds: F.oil20 }],
  ["4 polo coton 14 000 les 4", { category: CLOTHES, quantity: 4, max: 14_000, finds: F.polo }],
];

export const LOCAL: readonly EvalCase[] = family("local_vocabulary", "individual_search", WRITTEN);
