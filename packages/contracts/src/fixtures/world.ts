// The specs' illustrative world, as the mock serves it (docs/MILESTONES.md, Stage 0, "The contract";
// T60): Wednesday 2 December 2026 at 8:40 in Ouagadougou (UTC+0), Ben and Debby, the locality and its
// four zones, the branches the specs name, and the specs' products. Everything is synthetic: phone
// numbers are +226 0000 00xx, tokens say they're the mock's, and no photograph appears (FQ19).
//
// Maison Awa · Gounghin and Boutique Awa · Pissy (the M17 render's branch) are the fixtures' one
// merchant with two branches, to show branch scope (T20).

export const SERVER_TIME = "2026-12-02T08:40:00Z";

export const localities = {
  ouagadougou: { id: "loc_ouagadougou", name: "Ouagadougou" },
  bobo: { id: "loc_bobo_dioulasso", name: "Bobo-Dioulasso" },
} as const;

export const zones = {
  gounghin: { id: "zone_gounghin", name: "Gounghin" },
  pissy: { id: "zone_pissy", name: "Pissy" },
  patteDoie: { id: "zone_patte_doie", name: "Patte d’Oie" },
  ouaga2000: { id: "zone_ouaga_2000", name: "Ouaga 2000" },
} as const;

export const merchants = {
  boutiqueA: { id: "mer_boutique_a", business_name: "Boutique A" },
  wendElectronique: { id: "mer_wend_electronique", business_name: "Wend Électronique" },
  maisonAwa: { id: "mer_maison_awa", business_name: "Maison Awa" },
  alimentationWend: { id: "mer_alimentation_wend", business_name: "Alimentation Wend" },
  comptoirIssa: { id: "mer_comptoir_issa", business_name: "Comptoir Issa" },
  boutiqueIssa: { id: "mer_boutique_issa", business_name: "Boutique Issa" },
} as const;

function branch(id: string, merchant: { id: string }, name: string, zone: { id: string; name: string }) {
  return { id, merchant_id: merchant.id, name, zone };
}

export const branches = {
  boutiqueAGounghin: branch("br_boutique_a_gounghin", merchants.boutiqueA, "Boutique A", zones.gounghin),
  wendElectroniquePissy: branch(
    "br_wend_electronique_pissy",
    merchants.wendElectronique,
    "Wend Électronique",
    zones.pissy,
  ),
  maisonAwaGounghin: branch("br_maison_awa_gounghin", merchants.maisonAwa, "Maison Awa", zones.gounghin),
  boutiqueAwaPissy: branch("br_boutique_awa_pissy", merchants.maisonAwa, "Boutique Awa", zones.pissy),
  alimentationWendPissy: branch(
    "br_alimentation_wend_pissy",
    merchants.alimentationWend,
    "Alimentation Wend",
    zones.pissy,
  ),
  comptoirIssaPatteDoie: branch(
    "br_comptoir_issa_patte_doie",
    merchants.comptoirIssa,
    "Comptoir Issa",
    zones.patteDoie,
  ),
  boutiqueIssaOuaga2000: branch(
    "br_boutique_issa_ouaga_2000",
    merchants.boutiqueIssa,
    "Boutique Issa",
    zones.ouaga2000,
  ),
} as const;

/** Synthetic numbers, by their last two digits only in answers (T13). */
export const people = {
  ben: { id: "usr_ben", phone: "+22600000001", phone_suffix: "01", display_name: "Ben" },
  debby: { id: "usr_debby", phone: "+22600000002", phone_suffix: "02", display_name: "Debby" },
  awaOwner: { id: "usr_maison_awa_owner", phone: "+22600000003", phone_suffix: "03" },
  awaCashier: { id: "usr_boutique_awa_cashier", phone: "+22600000004", phone_suffix: "04" },
  awaInvitee: { id: "usr_maison_awa_invitee", phone: "+22600000005", phone_suffix: "05" },
  founder: { id: "usr_founder", phone: "+22600000009", phone_suffix: "09", display_name: "Ben" },
} as const;

export const categories = {
  alimentation: { id: "cat_alimentation", name: "Alimentation" },
  electromenager: { id: "cat_electromenager", name: "Électroménager" },
  electronique: { id: "cat_electronique", name: "Électronique" },
  energie: { id: "cat_energie", name: "Énergie solaire" },
  vetements: { id: "cat_vetements", name: "Vêtements" },
} as const;

function variant(
  id: string,
  label: string,
  product: string,
  category: { id: string },
  extra: { brand?: string; pack?: object; specs?: object[] } = {},
) {
  return {
    id,
    label,
    product_id: `prd_${id.slice(4)}`,
    product_name: product,
    category_id: category.id,
    ...(extra.brand === undefined ? {} : { brand: extra.brand }),
    pack: extra.pack ?? { count: 1 },
    specs: extra.specs ?? [],
    status: "active",
    version: 1,
  };
}

export const variants = {
  riz: variant(
    "var_riz_parfume_marque_du_marche_25kg",
    "Riz parfumé · Marque du Marché · sac de 25 kg",
    "Riz parfumé",
    categories.alimentation,
    {
      brand: "Marque du Marché",
      pack: { count: 1, size: { value: 25, unit: "kg" }, container: "sac" },
    },
  ),
  huile: variant("var_huile_vegetale_5l", "Huile végétale · 5 L", "Huile végétale", categories.alimentation, {
    pack: { count: 1, size: { value: 5, unit: "l" }, container: "bidon" },
  }),
  ventilateur: variant(
    "var_ventilateur_sur_pied",
    "Ventilateur sur pied",
    "Ventilateur sur pied",
    categories.electromenager,
  ),
  tv: variant("var_smart_tv_43", "Smart TV 43 pouces", "Smart TV", categories.electronique, {
    specs: [{ key: "ecran_pouces", label: "Écran", value: "43 pouces" }],
  }),
  kitSolaire: variant("var_kit_solaire", "Kit solaire", "Kit solaire", categories.energie),
  polo: variant("var_polo_coton_m", "Polo en coton · taille M", "Polo en coton", categories.vetements, {
    specs: [{ key: "taille", label: "Taille", value: "M" }],
  }),
} as const;

export function variantRef(v: { id: string; label: string }) {
  return { id: v.id, label: v.label };
}

export const hours = [
  { day: "monday", opens: "08:00", closes: "19:00" },
  { day: "tuesday", opens: "08:00", closes: "19:00" },
  { day: "wednesday", opens: "08:00", closes: "19:00" },
  { day: "thursday", opens: "08:00", closes: "19:00" },
  { day: "friday", opens: "08:00", closes: "12:30" },
  { day: "friday", opens: "15:00", closes: "19:00" },
  { day: "saturday", opens: "08:00", closes: "19:00" },
] as const;
