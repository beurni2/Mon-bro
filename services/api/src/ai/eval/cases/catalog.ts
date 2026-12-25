// The ids of db/seed/'s categories and entries the cases name (docs/plans/stage-2a-evaluation.md section 4).

import type { Labels, May } from "../case.ts";

export const TV = "cat_televiseurs";
export const PHONE = "cat_telephones";
export const FRIDGE = "cat_refrigerateurs";
export const RICE = "cat_riz";
export const OIL = "cat_huiles";
export const BUILD = "cat_materiaux";
export const FOOD = "cat_alimentation";
export const HOME = "cat_electromenager";
export const ELECTRONICS = "cat_electronique";
export const SOLAR = "cat_energie";
export const CLOTHES = "cat_vetements";

const HISENSE = "var_seed_hisense_43_wifi";
const KIVORA = "var_seed_kivora_43_wifi";
const TCL = "var_seed_tcl_43";
const LUMIVO = "var_seed_lumivo_32";
const NOVAPHONE = "var_seed_novaphone_a5";
const KORA = "var_seed_kora_x2";
const FRIGELIA = "var_seed_frigelia_r200";
const POLARIX = "var_seed_polarix_p200";
const RICE_50 = "var_seed_riz_brise_50kg";
const RICE_25 = "var_seed_riz_brise_25kg";
const GRAIN_DOR = "var_seed_riz_grain_dor_25kg";
const OIL_5 = "var_seed_huile_arachide_5l";
const OIL_20 = "var_seed_huile_arachide_20l";
const CEMENT = "var_seed_ciment_batifort_50kg";
const RICE_SCENTED = "prd_riz_parfume_marque_du_marche_25kg";
const RICE_MARKED = "var_riz_parfume_marque_du_marche_25kg";

/** The variants of a brand: only words that say the brand, or the model, name one. */
export const BRANDED: ReadonlySet<string> = new Set([
  HISENSE,
  KIVORA,
  TCL,
  LUMIVO,
  NOVAPHONE,
  KORA,
  FRIGELIA,
  POLARIX,
  GRAIN_DOR,
  CEMENT,
  RICE_MARKED,
]);

const BROKEN = { key: "type_riz", value: "brise" } as const;
const PEANUT = /arach/iu;
/** « 25 kg », « 25kg », « sac de 25 »: a pack's size, never a number of packs. */
const pack = (size: number, unit: string) =>
  new RegExp(
    String.raw`(?<!\d)${size} ?(?:${unit})(?!\p{L})|(?:sacs?|bidons?) (?:de )?${size}(?!\d)|(?<!\d)de ${size}(?!\d)`,
    "iu",
  );

/**
 * What describes each entry without a brand: the value a case's labels give (`says`), the words themselves, or
 * both. A reading that holds an entry nothing describes, a family whose size nobody said, has made it up.
 */
export const DESCRIBED: readonly {
  readonly product: string;
  readonly says?: { readonly key: string; readonly value: string | number };
  readonly words?: readonly RegExp[];
}[] = [
  { product: "prd_seed_tv_43", says: { key: "ecran_pouces", value: 43 } },
  { product: "prd_seed_tv_32", says: { key: "ecran_pouces", value: 32 } },
  ...["prd_smart_tv_43", "var_smart_tv_43"].map((product) => ({ product, words: [/smart|connect/iu] })),
  { product: "prd_seed_smartphone_128", says: { key: "stockage_go", value: 128 } },
  { product: "prd_seed_frigo_200", says: { key: "capacite_litres", value: 200 } },
  { product: "prd_seed_riz_brise", says: BROKEN },
  { product: RICE_50, says: BROKEN, words: [pack(50, "kg|kilos?")] },
  { product: RICE_25, says: BROKEN, words: [pack(25, "kg|kilos?")] },
  { product: RICE_SCENTED, words: [/parfum|sent bon/iu] },
  { product: "prd_seed_huile_arachide", words: [PEANUT] },
  { product: OIL_5, words: [PEANUT, pack(5, "l|litres?")] },
  { product: OIL_20, words: [PEANUT, pack(20, "l|litres?")] },
  ...["prd_huile_vegetale_5l", "var_huile_vegetale_5l"].map((product) => ({
    product,
    words: [/v[ée]g[ée]tale|de table/iu],
  })),
  { product: "prd_seed_ciment", words: [/[cs]iment/iu] },
  ...["prd_ventilateur_sur_pied", "var_ventilateur_sur_pied"].map((product) => ({ product, words: [/v[ae]ntil/iu] })),
  ...["prd_kit_solaire", "var_kit_solaire"].map((product) => ({ product, words: [/solaire|soleil|panneau/iu] })),
  ...["prd_polo_coton_m", "var_polo_coton_m"].map((product) => ({ product, words: [/polo/iu] })),
];

/** The entries a need finds: the family, and the variants that meet it; the variant alone when the words name it. */
export const FINDS = {
  tv: ["prd_seed_tv_43", "prd_seed_tv_32", HISENSE, KIVORA, TCL, LUMIVO],
  tv43: ["prd_seed_tv_43", HISENSE, KIVORA, TCL],
  tv43wifi: ["prd_seed_tv_43", HISENSE, KIVORA],
  tv32: ["prd_seed_tv_32", LUMIVO],
  tvUsed: ["prd_seed_tv_43", KIVORA],
  smartTv: ["prd_smart_tv_43", "var_smart_tv_43", "prd_seed_tv_43", HISENSE, KIVORA],
  hisense: [HISENSE],
  kivora: [KIVORA],
  tcl: [TCL],
  lumivo: [LUMIVO],
  phone: ["prd_seed_smartphone_128", NOVAPHONE, KORA],
  phoneDual: ["prd_seed_smartphone_128", NOVAPHONE],
  novaphone: [NOVAPHONE],
  kora: [KORA],
  fridge: ["prd_seed_frigo_200", FRIGELIA, POLARIX],
  fridgeFreezer: ["prd_seed_frigo_200", FRIGELIA],
  frigelia: [FRIGELIA],
  polarix: [POLARIX],
  rice: ["prd_seed_riz_brise", RICE_50, RICE_25, GRAIN_DOR],
  rice50: ["prd_seed_riz_brise", RICE_50],
  rice25: ["prd_seed_riz_brise", RICE_25, GRAIN_DOR],
  grainDor: [GRAIN_DOR],
  riceScented: [RICE_SCENTED, RICE_MARKED],
  riceMarked: [RICE_MARKED],
  oil: ["prd_seed_huile_arachide", OIL_5, OIL_20],
  oil5: ["prd_seed_huile_arachide", OIL_5],
  oil20: ["prd_seed_huile_arachide", OIL_20],
  oilVegetable: ["prd_huile_vegetale_5l", "var_huile_vegetale_5l"],
  cement: ["prd_seed_ciment", CEMENT],
  batifort: [CEMENT],
  fan: ["prd_ventilateur_sur_pied", "var_ventilateur_sur_pied"],
  solar: ["prd_kit_solaire", "var_kit_solaire"],
  polo: ["prd_polo_coton_m", "var_polo_coton_m"],
} as const satisfies Readonly<Record<string, readonly string[]>>;

/**
 * Scented rice is an attribute of Riz, and the one published scented rice is a bag in Alimentation: a right
 * reading holds either, so what it finds says nothing of it.
 */
export const SCENTED: Labels = {
  category: [RICE, FOOD],
  orHolds: [
    { category: RICE, requirements: { type_riz: "parfume" } },
    { category: FOOD, product: RICE_SCENTED },
  ],
};
/** « smart », « connectée »: the Wi-Fi, as likely as not. */
export const WIFI: May = { requirements: { wifi: [true] } };
/** « combiné », once it is a refrigerator: the freezer. */
export const FREEZER: May = { requirements: { congelateur: [true] } };

const OIL_VEGETABLE = "var_huile_vegetale_5l";
/** What a need finds among the packs Le Prix du Jour's cases follow: each a pack, never a family. */
export const PACKS = {
  rice: [RICE_50, RICE_25, GRAIN_DOR, RICE_MARKED],
  /** Broken rice alone; and any rice of the size. */
  rice25: [RICE_25, GRAIN_DOR],
  riceAny25: [RICE_25, GRAIN_DOR, RICE_MARKED],
  rice50: [RICE_50],
  oilAny: [OIL_5, OIL_20, OIL_VEGETABLE],
  oil5: [OIL_5],
  oil20: [OIL_20],
  oilVegetable: [OIL_VEGETABLE],
  tv: [HISENSE, KIVORA, TCL, LUMIVO],
  tv43: [HISENSE, KIVORA, TCL],
  tvWifi: [HISENSE, KIVORA],
  phone: [NOVAPHONE, KORA],
  fridge: [FRIGELIA, POLARIX],
  fan: ["var_ventilateur_sur_pied"],
  solar: ["var_kit_solaire"],
  polo: ["var_polo_coton_m"],
} as const satisfies Readonly<Record<string, readonly string[]>>;

/** The packs those cases' runs follow, for a transaction's time (../run.ts): every invented one. */
export const FOLLOWED: readonly string[] = [...new Set([...Object.values(PACKS).flat(), CEMENT, "var_smart_tv_43"])];
