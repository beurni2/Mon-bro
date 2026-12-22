// Registrations and missing products, 100 cases (ai §18.1; cat §5): what a shop's staff would type in Mes
// produits to find the published products their branch sells, by category, brand, value and condition, and
// products the catalog doesn't hold, whose words are read as they are, never as something it has. Synthetic
// (../case.ts); the list only grows at its end.

import { family, type EvalCase, type Written } from "../case.ts";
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
} from "./catalog.ts";

const F = FINDS;
const NONE: Written[1] = { asks: [{ reason: "unknown_specification" }] };

const WRITTEN: readonly Written[] = [
  // By category.
  ["téléviseurs", { category: TV, finds: F.tv }],
  ["Nous vendons des téléviseurs.", { category: TV, finds: F.tv }],
  ["les téléphones portables", { category: PHONE, finds: F.phone }],
  ["smartphones neufs", { category: PHONE, condition: "new", finds: F.phone }],
  ["réfrigérateurs", { category: FRIDGE, finds: F.fridge }],
  ["frigos", { category: FRIDGE, finds: F.fridge }],
  ["riz en sac", { category: [RICE, FOOD], finds: F.rice }],
  ["huiles d'arachide", { category: OIL, finds: F.oil }],
  ["ciment", { category: BUILD, finds: F.cement }],
  ["Notre boutique vend du ciment en sac de 50 kg.", { category: BUILD, finds: F.cement }],
  ["ventilateurs", { category: HOME, finds: F.fan }],
  ["kits solaires", { category: SOLAR, finds: F.solar }],
  ["polos en coton", { category: CLOTHES, finds: F.polo }],
  ["Nous avons des télés neuves.", { category: TV, condition: "new", finds: F.tv }],
  ["téléviseurs d'occasion", { category: TV, condition: "used", finds: F.kivora }],
  ["matériaux de construction", { category: BUILD, finds: F.cement }],
  ["électronique", { category: ELECTRONICS, finds: F.smartTv }],

  // By brand.
  ["Hisense", { may: { category: [TV] }, brand: "Hisense", finds: F.hisense }],
  ["téléviseurs Hisense", { category: TV, brand: "Hisense", finds: F.hisense }],
  ["les télés TCL", { category: TV, brand: "TCL", finds: F.tcl }],
  ["Nous vendons la marque Kivora.", { may: { category: [TV] }, brand: "Kivora", finds: F.kivora }],
  ["Kivora d'occasion", { may: { category: [TV] }, brand: "Kivora", condition: "used", finds: F.kivora }],
  ["téléviseur Lumivo", { category: TV, brand: "Lumivo", finds: F.lumivo }],
  ["Novaphone", { may: { category: [PHONE] }, brand: "Novaphone", finds: F.novaphone }],
  ["téléphones Novaphone neufs", { category: PHONE, brand: "Novaphone", condition: "new", finds: F.novaphone }],
  ["Kora", { may: { category: [PHONE] }, brand: "Kora", finds: F.kora }],
  ["smartphone Kora X2", { category: PHONE, brand: "Kora", finds: F.kora }],
  ["Frigélia", { may: { category: [FRIDGE] }, brand: "Frigélia", finds: F.frigelia }],
  ["réfrigérateurs frigelia", { category: FRIDGE, brand: "Frigélia", finds: F.frigelia }],
  ["Polarix P-200", { may: { category: [FRIDGE] }, brand: "Polarix", finds: F.polarix }],
  ["riz Grain d'Or", { category: RICE, brand: "Grain d’Or", finds: F.grainDor }],
  ["ciment Bâtifort", { category: BUILD, brand: "Bâtifort", finds: F.batifort }],
  ["ciment batifort cpj 45", { category: BUILD, brand: "Bâtifort", finds: F.batifort }],
  ["riz Marque du Marché", { category: [FOOD, RICE], brand: "Marque du Marché", finds: F.riceScented }],
  ["le Novaphone A5", { may: { category: [PHONE] }, brand: "Novaphone", finds: F.novaphone }],

  // By value.
  ["téléviseurs 43 pouces", { category: TV, requirements: { ecran_pouces: 43 }, finds: F.tv43 }],
  [
    "téléviseurs 32 pouces neufs",
    { category: TV, requirements: { ecran_pouces: 32 }, condition: "new", finds: F.tv32 },
  ],
  ["téléviseurs avec Wi-Fi", { category: TV, requirements: { wifi: true }, finds: F.tv43wifi }],
  ["télés 43 pouces wifi", { category: TV, requirements: { ecran_pouces: 43, wifi: true }, finds: F.tv43wifi }],
  [
    "Hisense 43 pouces Wi-Fi",
    { category: TV, brand: "Hisense", requirements: { ecran_pouces: 43, wifi: true }, finds: F.hisense },
  ],
  ["TCL 43 pouces", { category: TV, brand: "TCL", requirements: { ecran_pouces: 43 }, finds: F.tcl }],
  ["Lumivo 32 pouces", { category: TV, brand: "Lumivo", requirements: { ecran_pouces: 32 }, finds: F.lumivo }],
  ["smartphones 128 Go", { category: PHONE, requirements: { stockage_go: 128 }, finds: F.phone }],
  ["smartphones double SIM", { category: PHONE, requirements: { double_sim: true }, finds: F.novaphone }],
  [
    "téléphones 128 Go double SIM neufs",
    { category: PHONE, requirements: { stockage_go: 128, double_sim: true }, condition: "new", finds: F.novaphone },
  ],
  ["Novaphone 128 Go", { category: PHONE, brand: "Novaphone", requirements: { stockage_go: 128 }, finds: F.novaphone }],
  ["Kora 128 Go", { category: PHONE, brand: "Kora", requirements: { stockage_go: 128 }, finds: F.kora }],
  ["réfrigérateurs 200 litres", { category: FRIDGE, requirements: { capacite_litres: 200 }, finds: F.fridge }],
  ["réfrigérateurs avec congélateur", { category: FRIDGE, requirements: { congelateur: true }, finds: F.frigelia }],
  [
    "Frigélia 200 litres avec congélateur",
    {
      category: FRIDGE,
      brand: "Frigélia",
      requirements: { capacite_litres: 200, congelateur: true },
      finds: F.frigelia,
    },
  ],
  ["riz brisé", { category: RICE, requirements: { type_riz: "brise" }, finds: F.rice }],
  ["riz brisé sac de 50 kg", { category: RICE, requirements: { type_riz: "brise" }, finds: F.rice50 }],
  [
    "riz brisé 25 kg Grain d'Or",
    { category: RICE, brand: "Grain d’Or", requirements: { type_riz: "brise" }, finds: F.grainDor },
  ],
  ["huile d'arachide raffinée", { category: OIL, requirements: { procede: "raffinee" }, finds: F.oil }],
  [
    "huile d'arachide raffinée bidon de 20 litres",
    { category: OIL, requirements: { procede: "raffinee" }, finds: F.oil20 },
  ],
  ["huile d'arachide 5 litres", { category: OIL, finds: F.oil5 }],
  ["huile végétale 5 litres", { category: [FOOD, OIL], finds: F.oilVegetable }],

  // Whole sentences, for the shop.
  [
    "Bonjour, nous avons en rayon des téléviseurs Hisense de 43 pouces.",
    { category: TV, brand: "Hisense", requirements: { ecran_pouces: 43 }, finds: F.hisense },
  ],
  [
    "Nous venons de recevoir des smartphones Kora neufs.",
    { category: PHONE, brand: "Kora", condition: "new", finds: F.kora },
  ],
  ["Je voudrais enregistrer nos réfrigérateurs Polarix.", { category: FRIDGE, brand: "Polarix", finds: F.polarix }],
  ["Quels téléviseurs peut-on ajouter à nos produits ?", { category: TV, finds: F.tv }],
  [
    "Notre dépôt vend du riz brisé en sacs de 25 et 50 kg.",
    { category: RICE, requirements: { type_riz: "brise" }, finds: F.rice },
  ],
  ["Nous faisons surtout l'huile d'arachide en bidon de 20 litres.", { category: OIL, finds: F.oil20 }],
  ["Quincaillerie : ciment Bâtifort uniquement.", { category: BUILD, brand: "Bâtifort", finds: F.batifort }],
  [
    "Nous vendons des téléphones double puce.",
    { category: PHONE, requirements: { double_sim: true }, finds: F.novaphone },
  ],
  ["Nos ventilateurs sur pied sont neufs.", { category: HOME, condition: "new", finds: F.fan }],
  ["Le kit solaire complet, neuf.", { category: SOLAR, condition: "new", finds: F.solar }],
  ["Montrez-moi les téléviseurs 32 pouces.", { category: TV, requirements: { ecran_pouces: 32 }, finds: F.tv32 }],

  // A product the catalog doesn't hold, in a category it does: what is said is read, and nothing is invented.
  ["téléviseurs 65 pouces", { category: TV, requirements: { ecran_pouces: 65 } }],
  ["téléviseur 55 pouces neuf", { category: TV, requirements: { ecran_pouces: 55 }, condition: "new" }],
  ["smartphones 512 Go", { category: PHONE, requirements: { stockage_go: 512 } }],
  ["smartphone 256 Go double SIM", { category: PHONE, requirements: { stockage_go: 256, double_sim: true } }],
  ["réfrigérateurs 400 litres", { category: FRIDGE, requirements: { capacite_litres: 400 } }],
  ["riz étuvé", { category: RICE, requirements: { type_riz: "etuve" } }],
  ["huile d'arachide artisanale", { category: OIL, requirements: { procede: "artisanale" } }],
  ["téléphones d'occasion", { category: PHONE, condition: "used" }],
  ["téléviseurs de la marque Zentral", { category: TV }],
  ["smartphones Orbitel", { category: PHONE }],
  ["réfrigérateur Glacio 200 litres", { category: FRIDGE, requirements: { capacite_litres: 200 } }],
  ["ciment de la marque Rocfort", { category: BUILD }],

  // Nothing the catalog's categories hold.
  ["machines à coudre", NONE],
  ["Nous vendons des motos.", NONE],
  ["ordinateurs portables", { ...NONE, orHolds: [{ category: ELECTRONICS }] }],
  ["chaussures de sécurité", { ...NONE, orHolds: [{ category: CLOTHES }] }],
  ["machine à laver 7 kg", { ...NONE, orHolds: [{ category: HOME }] }],
  ["lits et matelas", NONE],
  ["pièces détachées pour vélo", NONE],
  ["fournitures scolaires", NONE],
  ["produits de beauté", NONE],
  ["groupes électrogènes", NONE],

  // A negation, two values, a value not known.
  [
    "téléviseurs sans Wi-Fi",
    { category: TV, asks: [{ reason: "negation", key: "wifi" }], orHolds: [{ requirements: { wifi: false } }] },
  ],
  [
    "réfrigérateurs sans congélateur",
    {
      category: FRIDGE,
      asks: [{ reason: "negation", key: "congelateur" }],
      orHolds: [{ requirements: { congelateur: false } }],
    },
  ],
  [
    "téléphones, pas de double SIM",
    {
      category: PHONE,
      asks: [{ reason: "negation", key: "double_sim" }],
      orHolds: [{ requirements: { double_sim: false } }],
    },
  ],
  [
    "riz brisé ou parfumé",
    {
      category: RICE,
      may: { requirements: { type_riz: ["brise", "parfume"] } },
      asks: [
        { reason: "conflicting_values", key: "type_riz" },
        { reason: "ambiguous_term", key: "type_riz" },
      ],
    },
  ],
  [
    "téléviseurs neufs, pas d'occasion",
    {
      category: TV,
      condition: "new",
      asks: [{ reason: "negation", field: "condition" }],
      orHolds: [{ condition: "new" }],
    },
  ],
  ["combinés", { asks: [{ reason: "ambiguous_term", among: [PHONE, FRIDGE] }], may: FREEZER }],
  ["sacs de 50 kg", { asks: [{ reason: "ambiguous_term", among: [RICE, BUILD, FOOD] }] }],
  ["des téléviseurs, je ne connais pas la taille", { category: TV, unknown: ["ecran_pouces"] }],
  ["frigos, le nombre de litres je ne sais pas", { category: FRIDGE, unknown: ["capacite_litres"] }],
  ["téléviseurs et téléphones", { asks: [{ reason: "ambiguous_term", among: [TV, PHONE] }] }],
];

export const REGISTRATIONS: readonly EvalCase[] = family("registrations", "merchant_product_selection", WRITTEN);
