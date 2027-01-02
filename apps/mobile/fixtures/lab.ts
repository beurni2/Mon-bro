// The Lab's data: the specs' fixtures only (Ben, his zones, Boutique A · Gounghin's fan, Maison
// Awa · Gounghin), and a synthetic number ending in 27 as handoff 1's frames show it (T60: no real
// person's number).
import type { ShopWanted } from "../src/api/branchWanted.ts";
import type { TheirWanted } from "../src/api/buyingPlans.ts";
import type { PlanCheck, PlanEdition, PlanLimits, PlanProblem, ShopPlan } from "../src/api/branchPlans.ts";
import type { PlaceQuote } from "../src/api/joining.ts";
import type { MyPlace, TheirPlan } from "../src/api/plans.ts";
import type { OwnCard } from "../src/api/products.ts";
import type { MyPurchase } from "../src/api/receipt.ts";
import type { BuyerImage } from "../src/api/requests.ts";
import type { CampaignGuidanceBody } from "../src/api/shapes.ts";
import type { PlanFields } from "../src/pro/planForm.ts";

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
  /** M01 / Première boutique's address, as handoff 1's F22 writes it. */
  address: "Adresse de démonstration · Gounghin",
  phone: "00000027",
  phoneSuffix: "27",
  code: "482916",
  /** B03's lists, as the contract's examples give them (packages/contracts/src/fixtures): the two
   * cities, Ouagadougou open and Bobo-Dioulasso not yet; Ouagadougou's four zones; the catalog's
   * five categories. */
  cities: [
    { id: "loc_ouagadougou", name: "Ouagadougou", active: true },
    { id: "loc_bobo_dioulasso", name: "Bobo-Dioulasso", active: false },
  ],
  /** A city with many zones, by name, as the server lists them (ADR-113): illustrative, like the four below. */
  manyZones: [
    "Balkuy",
    "Bendogo",
    "Bilbalogo",
    "Cissin",
    "Dapoya",
    "Dassasgho",
    "Gounghin",
    "Hamdalaye",
    "Kalgondin",
    "Kamsonghin",
    "Karpala",
    "Kilwin",
    "Kossodo",
    "Koulouba",
    "Larlé",
    "Nagrin",
    "Ouaga 2000",
    "Paspanga",
    "Patte d’Oie",
    "Pissy",
    "Rimkieta",
    "Samandin",
    "Somgandé",
    "Tampouy",
    "Tanghin",
    "Wemtenga",
    "Zogona",
    "Zone du Bois",
  ].map((name, at) => ({ id: `zone_many_${String(at)}`, name })),
  cityZones: [
    { id: "zone_gounghin", name: "Gounghin" },
    { id: "zone_ouaga_2000", name: "Ouaga 2000" },
    { id: "zone_patte_doie", name: "Patte d’Oie" },
    { id: "zone_pissy", name: "Pissy" },
  ],
  categories: [
    { id: "cat_alimentation", name: "Alimentation" },
    { id: "cat_electromenager", name: "Électroménager" },
    { id: "cat_electronique", name: "Électronique" },
    { id: "cat_energie", name: "Énergie solaire" },
    { id: "cat_vetements", name: "Vêtements" },
  ],
} as const;

/** The answers the Lab's queries start with (src/lab/LabData.tsx), in the contract's shapes and with
 * the mock's ids (packages/contracts/src/fixtures/world.ts): Ben's profile, and Maison Awa's owner
 * in Espace Pro with its two branches. The server's time is the specs' "now". */
export const labServerTime = "2026-12-02T08:40:00.000Z";

const gounghin = { id: "zone_gounghin", name: "Gounghin" };
const pissy = { id: "zone_pissy", name: "Pissy" };
const patteDoie = { id: "zone_patte_doie", name: "Patte d’Oie" };
const maisonAwa = { id: "mer_maison_awa", business_name: "Maison Awa" };
const ownerCapabilities = [
  "answer_requests",
  "confirm_prices",
  "publish_offers",
  "adjust_stock",
  "confirm_pickups",
  "view_settlements",
  "manage_branches",
  "manage_staff",
] as const;

export const labAnswers = {
  me: {
    id: "usr_ben",
    phone_suffix: "27",
    display_name: "Ben",
    locality: { id: "loc_ouagadougou", name: "Ouagadougou" },
    zones: [gounghin, pissy, patteDoie],
    archived_zones: [],
    interest_category_ids: [],
    profile_complete: true,
    version: 3,
    created_at: "2026-11-20T10:00:00.000Z",
  },
  pro: {
    merchants: [maisonAwa],
    branches: [
      {
        branch: { id: "br_maison_awa_gounghin", merchant_id: maisonAwa.id, name: "Maison Awa", zone: gounghin },
        roles: ["owner" as const],
        capabilities: [...ownerCapabilities],
      },
      {
        branch: { id: "br_boutique_awa_pissy", merchant_id: maisonAwa.id, name: "Boutique Awa", zone: pissy },
        roles: ["owner" as const],
        capabilities: [...ownerCapabilities],
      },
    ],
    invitations: [],
  },
};

/** Maison Awa as its owner reads it (M02), in each of handoff 1's F24 to F29 states: the times are
 * F24's "2 décembre à 09:05", the reasons Studio's words in F25, F27 and F28. */
const PLAN_CHECKS = ["settlement_identity", "operational_readiness", "paid_feature"] as const;
type Status = "submitted" | "needs_information" | "approved" | "restricted" | "rejected" | "draft";
const at = "2026-12-02T09:05:00.000Z";
export function labMerchant(
  status: Status,
  more: {
    reason?: string;
    requested_items?: (
      "branch_photo" | "branch_address" | "branch_hours" | "business_name" | "business_phone" | "categories"
    )[];
    permitted_activities?: ("answer_requests" | "confirm_daily_prices" | "offer_plans")[];
    eligibility?: "not_started" | "pending" | "eligible" | "suspended";
  } = {},
) {
  const decided = status !== "submitted" && status !== "draft";
  return {
    id: maisonAwa.id,
    business_name: maisonAwa.business_name,
    business_phone_suffix: "27",
    category_ids: ["cat_electronique"],
    branches: [{ id: "br_maison_awa_gounghin", merchant_id: maisonAwa.id, name: "Maison Awa", zone: gounghin }],
    verification: {
      id: "ver_maison_awa",
      status,
      permitted_activities: more.permitted_activities ?? [],
      requested_items: more.requested_items ?? [],
      ...(more.reason ? { reason: more.reason } : {}),
      ...(status !== "draft" ? { submitted_at: at } : {}),
      ...(decided ? { decided_at: at } : {}),
      version: 2,
    },
    campaign_eligibility: {
      status: more.eligibility ?? "not_started",
      missing: more.eligibility === "eligible" ? [] : [...PLAN_CHECKS],
    },
    version: 2,
    created_at: at,
  };
}

/** M07's and M11's data (slice 6), as handoff 1's F33 to F39 draw it: the specs' rice and television,
 * in the contract's shapes, at Maison Awa · Gounghin, with F37's counts (50 on hand, 5 reserved, 30
 * in a Plan d'offre, 15 free) and F36's "Inventaire de contrôle". */
const riz = {
  id: "var_riz_parfume_marque_du_marche_25kg",
  label: "Riz parfumé · Marque du Marché · sac de 25 kg",
  product_id: "prd_riz_parfume",
  product_name: "Riz parfumé",
  category_id: "cat_alimentation",
  brand: "Marque du Marché",
  pack: { count: 1, container: "sac", size: { value: 25, unit: "kg" as const } },
  specs: [],
  status: "active" as const,
  version: 1,
};
const tvLine = { id: "var_smart_tv_43", label: "Smart TV 43 pouces" };
export const labCatalog = {
  riz,
  tv: tvLine,
  counts: { on_hand: 50, free: 15, reserved: 5, pooled: 30 },
  movements: [
    {
      id: "mvt_2",
      reason: "discrepancy" as const,
      on_hand_delta: -2,
      reserved_delta: 0,
      pooled_delta: 0,
      counts_after: { on_hand: 50, free: 15, reserved: 5, pooled: 30 },
      version_after: 6,
      note: "Casse au déchargement",
      recorded_by: { source: "branch" as const, display_name: "Awa" },
      recorded_at: at,
    },
    // A buyer's reservation held two and its hold lapsed (the api lane's slice 5): named by no one (FQ48).
    {
      id: "mvt_release",
      reason: "release" as const,
      on_hand_delta: 0,
      reserved_delta: -2,
      pooled_delta: 0,
      counts_after: { on_hand: 52, free: 17, reserved: 5, pooled: 30 },
      version_after: 5,
      recorded_by: { source: "reservation" as const },
      recorded_at: "2026-12-02T07:50:00.000Z",
    },
    {
      id: "mvt_reserve",
      reason: "reserve" as const,
      on_hand_delta: 0,
      reserved_delta: 2,
      pooled_delta: 0,
      counts_after: { on_hand: 52, free: 15, reserved: 7, pooled: 30 },
      version_after: 4,
      recorded_by: { source: "reservation" as const },
      recorded_at: "2026-12-01T18:20:00.000Z",
    },
    {
      id: "mvt_1",
      reason: "count" as const,
      on_hand_delta: 2,
      reserved_delta: 0,
      pooled_delta: 0,
      counts_after: { on_hand: 52, free: 17, reserved: 5, pooled: 30 },
      version_after: 3,
      note: "Inventaire de contrôle",
      recorded_by: { source: "branch" as const, display_name: "Awa" },
      recorded_at: "2026-12-01T17:30:00.000Z",
    },
    // A reservation handed over at the counter (the api lane's slice 6): its two units left the shelf
    // with their buyer, recorded by the person who confirmed it, the buyer named nowhere (FQ48).
    {
      id: "mvt_handover",
      reason: "handover" as const,
      on_hand_delta: -2,
      reserved_delta: -2,
      pooled_delta: 0,
      counts_after: { on_hand: 50, free: 15, reserved: 5, pooled: 30 },
      version_after: 2,
      recorded_by: { source: "branch" as const, display_name: "Awa" },
      recorded_at: "2026-12-01T16:45:00.000Z",
    },
  ],
  /** The branch's lines in the server's order (by label, then new before used, ADR-052): the fan held
   * new and used, each its own line. */
  lines: [
    {
      id: "var_riz_parfume_marque_du_marche_25kg",
      condition: "new" as const,
      label: "Riz parfumé · Marque du Marché · sac de 25 kg",
      counts: { on_hand: 40, free: 40, reserved: 0, pooled: 0 },
    },
    {
      id: "var_smart_tv_43",
      condition: "new" as const,
      label: "Smart TV 43 pouces",
      counts: { on_hand: 50, free: 15, reserved: 5, pooled: 30 },
    },
    {
      id: "var_ventilateur_sur_pied",
      condition: "new" as const,
      label: "Ventilateur sur pied 16 pouces",
      counts: { on_hand: 12, free: 12, reserved: 0, pooled: 0 },
    },
    {
      id: "var_ventilateur_sur_pied",
      condition: "used" as const,
      label: "Ventilateur sur pied 16 pouces",
      counts: { on_hand: 2, free: 2, reserved: 0, pooled: 0 },
    },
  ],
  sentAt: at,
};

/** M11 after a Plan d'offre (Stage 6): 20 set aside when it was published, one for each of its two buyers, the rest
 * given back at its close. */
const planMoved = (
  id: string,
  reason: "pool" | "allot" | "unpool",
  [reserved, pooled]: [number, number],
  [free, held, aside]: [number, number, number],
  version: number,
  when: string,
) => ({
  id: `mvt_${id}`,
  reason,
  on_hand_delta: 0,
  reserved_delta: reserved,
  pooled_delta: pooled,
  counts_after: { on_hand: 50, free, reserved: held, pooled: aside },
  version_after: version,
  recorded_by: { source: "campaign" as const },
  campaign_id: "plan_ventilateur",
  recorded_at: when,
});
export const labPlanStock = {
  counts: { on_hand: 50, free: 48, reserved: 2, pooled: 0 },
  movements: [
    planMoved("unpool", "unpool", [0, -18], [48, 2, 0], 5, "2026-12-01T18:00:00.000Z"),
    planMoved("allot_2", "allot", [1, -1], [30, 2, 18], 4, "2026-12-01T18:00:00.000Z"),
    planMoved("allot_1", "allot", [1, -1], [30, 1, 19], 3, "2026-12-01T18:00:00.000Z"),
    planMoved("pool", "pool", [0, 20], [30, 0, 20], 2, "2026-11-28T09:10:00.000Z"),
  ],
};

/** M11 once a discrepancy found fewer units than reservations hold (the api lane's slice 5 part 2):
 * the TV's line counted 7, five reserved by buyers, then 4 broken; 2 reserved units are missing, so
 * free stock is 0 (on hand + uncovered = free + reserved + pooled). */
export const labUncovered = {
  counts: { on_hand: 3, free: 0, reserved: 5, pooled: 0, uncovered: 2 },
  movements: [
    {
      id: "mvt_gap",
      reason: "discrepancy" as const,
      on_hand_delta: -4,
      reserved_delta: 0,
      pooled_delta: 0,
      counts_after: { on_hand: 3, free: 0, reserved: 5, pooled: 0, uncovered: 2 },
      version_after: 3,
      note: "Casse au déchargement",
      recorded_by: { source: "branch" as const, display_name: "Awa" },
      recorded_at: at,
    },
    {
      id: "mvt_held",
      reason: "reserve" as const,
      on_hand_delta: 0,
      reserved_delta: 5,
      pooled_delta: 0,
      counts_after: { on_hand: 7, free: 2, reserved: 5, pooled: 0 },
      version_after: 2,
      recorded_by: { source: "reservation" as const },
      recorded_at: "2026-12-01T18:20:00.000Z",
    },
    {
      id: "mvt_first",
      reason: "count" as const,
      on_hand_delta: 7,
      reserved_delta: 0,
      pooled_delta: 0,
      counts_after: { on_hand: 7, free: 7, reserved: 0, pooled: 0 },
      version_after: 1,
      note: "Inventaire de départ",
      recorded_by: { source: "branch" as const, display_name: "Awa" },
      recorded_at: "2026-12-01T17:30:00.000Z",
    },
  ],
};

/** Mes produits' data (slice 3a), as handoff 3's part 2 F02 to F10 draw it at Maison Awa ·
 * Gounghin: the TCL and Hisense 43″ televisions and the cotton polo in sizes M and S, each with no
 * approved photograph yet (the labelled placeholder, FQ56), in the shapes src/api/products.ts keeps. */
const screen43 = { type: "number" as const, label: "Écran", display: "43 pouces", on_card: true };
const smartTv = { type: "boolean" as const, label: "Smart TV", display: "Oui", on_card: true, yes: true };
const wifiYes = { type: "boolean" as const, label: "Wi-Fi", display: "Oui", on_card: true, yes: true };
const poloSize = (size: string) => ({
  type: "choice" as const,
  label: "Taille",
  display: `Taille ${size}`,
  on_card: true,
});
const cotton = { type: "choice" as const, label: "Matière", display: "coton", on_card: true };
const tcl = { id: "var_tcl_43", title: "TCL 43″ Smart TV Wi-Fi", attributes: [screen43, smartTv, wifiYes] };
const hisense = { id: "var_hisense_43", title: "Hisense 43″ Smart TV Wi-Fi", attributes: [screen43, smartTv, wifiYes] };
const poloM = { id: "var_polo_m", title: "Polo en coton", attributes: [poloSize("M"), cotton] };
const poloS = { id: "var_polo_s", title: "Polo en coton", attributes: [poloSize("S"), cotton] };
const registration = (
  id: string,
  variant: typeof tcl | typeof poloM,
  state: "active" | "paused",
  availability: "available" | "unknown" | "unavailable",
) => ({
  id,
  variant,
  archived: false,
  condition: "new" as const,
  state,
  availability,
  confirmed_at: "2026-12-02T09:10:00.000Z",
  version: 1,
});

const shelfPrice = (amount: number, expiresAt: string) => ({
  version: 1,
  last: { availability: "in_stock" as const, amount, expiresAt },
});

const SEEN_UNTIL = "2026-12-03T08:10:00.000Z";
export const labProducts = {
  cards: { tcl, hisense, poloM, poloS },
  /** Mes produits (ADR-089): a price buyers see and a count; one in pause; a price past its 24 hours, two units
   * reserved; none left, its price still in its 24 hours. */
  registered: [
    {
      ...registration("bpr_tcl", tcl, "active", "available"),
      price: shelfPrice(125_000, SEEN_UNTIL),
      stock: { version: 3, onHand: 4, reserved: 0 },
    },
    registration("bpr_hisense", hisense, "paused", "unknown"),
    {
      ...registration("bpr_polo_m", poloM, "active", "available"),
      price: { ...shelfPrice(4_500, "2026-12-02T07:30:00.000Z"), reason: "expired" as const },
      stock: { version: 5, onHand: 12, reserved: 2 },
    },
    {
      ...registration("bpr_polo_s", poloS, "active", "unavailable"),
      price: { ...shelfPrice(4_800, "2026-12-03T07:40:00.000Z"), reason: "product_unavailable" as const },
      stock: { version: 2, onHand: 0, reserved: 0 },
    },
  ],
  /** When these pages are read. */
  now: "2026-12-02T09:10:00.000Z",
  /** How long buyers still see the first one's price. */
  seenUntil: SEEN_UNTIL,
};

/** A missing product's proposal (slice 3b), as handoff 3's part 2 F12 to F15 draw it at Maison Awa ·
 * Gounghin: the cotton polo in size L, which the catalog lacks beside S and M; proposed new with the
 * shop's consent, Studio's question about its label, the shop's answer, then its approval and its
 * registration, once. In the shapes src/api/proposals.ts keeps; the reference photo by id alone. */
const poloL = {
  category_id: "cat_polos",
  product_name: "Polo en coton",
  pack: { count: 1 },
  specs: [],
  attributes: [
    { type: "choice" as const, key: "taille", label: "Taille", display: "L", value: "l" },
    { type: "choice" as const, key: "matiere", label: "Matière", display: "Coton", value: "coton" },
  ],
};
const awaGounghin = { id: "br_maison_awa_gounghin", merchant_id: maisonAwa.id, name: "Maison Awa", zone: gounghin };
const asked = {
  kind: "request" as const,
  message: "La taille L est-elle lisible sur l’étiquette\u00A0? Vous pouvez joindre une photo de cette étiquette.",
  at: "2026-12-02T10:00:00.000Z",
};
const answered = {
  kind: "answer" as const,
  message: "L’étiquette indique L et coton.",
  at: "2026-12-02T10:20:00.000Z",
};
const proposal = {
  id: "cpr_polo_l",
  branch: awaGounghin,
  proposed: poloL,
  photos: [{ id: "upl_etiquette" }],
  status: "submitted" as const,
  created_at: "2026-12-02T09:05:00.000Z",
  version: 1,
  condition: "new" as const,
  consented_at: "2026-12-02T09:05:00.000Z",
  exchanges: [] as { kind: "request" | "answer"; message: string; at: string }[],
};
const decided = {
  ...proposal,
  version: 4,
  decided_at: "2026-12-02T11:00:00.000Z",
  exchanges: [asked, answered],
};

export const labProposals = {
  /** F12's categories, as it names them. */
  categories: [
    { id: "cat_tv", name: "Électronique · Téléviseurs" },
    { id: "cat_polos", name: "Vêtements · Polos" },
  ],
  polos: "Vêtements · Polos",
  /** F14's question. */
  request: asked,
  /** F12 filled: the name with its size, the category, Neuf (ADR-089). */
  fields: {
    category: "cat_polos",
    product: "Polo en coton, taille L",
    brand: "",
    condition: "new" as const,
  },
  submitted: proposal,
  /** F14: Studio's question, waiting for the answer. */
  asked: { ...proposal, status: "needs_information" as const, version: 2, exchanges: [asked] },
  /** The proposal waiting again after the shop's answer (built from components). */
  answered: { ...proposal, version: 3, exchanges: [asked, answered] },
  /** F15: approved and registered once, active, its availability unknown. */
  approved: {
    ...decided,
    status: "accepted" as const,
    variant: { id: "var_polo_l", label: "Polo en coton · Taille L · coton" },
    registration: { outcome: "registered" as const, branch_product_id: "bpr_polo_l" },
  },
  registered: {
    id: "bpr_polo_l",
    variant: { id: "var_polo_l", title: "Polo en coton", attributes: [poloSize("L"), cotton] },
    archived: false,
    condition: "new" as const,
    state: "active" as const,
    availability: "unknown" as const,
    confirmed_at: "2026-12-02T11:00:00.000Z",
    version: 1,
  },
  /** Merged into an existing variant that differs from the description: not registered (cat §6.1). */
  unregistered: {
    ...decided,
    status: "matched" as const,
    variant: { id: "var_polo_l", label: "Polo en coton · Taille L · coton" },
    registration: { outcome: "not_registered" as const, reason: "not_as_described" as const },
  },
  rejected: {
    ...decided,
    status: "rejected" as const,
    reason: "Cette référence existe déjà\u00A0: Polo en coton · Taille L · coton.",
  },
  withdrawn: { ...proposal, status: "withdrawn" as const, version: 2 },
  /** Another product, refused two days before: as Mes produits' list keeps it, without its reason. */
  refused: {
    ...proposal,
    id: "cpr_savon",
    proposed: {
      category_id: "cat_alimentation",
      product_name: "Savon de Marseille",
      brand: "Le Chat",
      pack: { count: 1, container: "carton", size: { value: 1, unit: "kg" as const } },
      specs: [],
    },
    status: "rejected" as const,
    version: 2,
    created_at: "2026-11-29T10:00:00.000Z",
    decided_at: "2026-11-30T10:00:00.000Z",
  },
  /** The screens' now: after Studio decided. */
  now: "2026-12-02T11:30:00.000Z",
};

/** Trouve-moi ça's data (slice 4a), as handoff 3's part 1 F02 to F05 draw B05 for Ben: the family
 * "Téléviseur 43 pouces" and its Hisense and TCL models, none with an approved photograph yet (the
 * labelled placeholder, FQ56), counted in his zones (3 for the family, 2 for each model), in the
 * shapes src/api/requests.ts keeps. A model's card states its resolution; what the family fixes
 * stays off its card. */
const screenSize = { key: "taille_ecran", label: "Taille d’écran", display: "43 pouces", onCard: false };
const smart = { key: "smart_tv", label: "Smart TV", display: "Oui", onCard: false, yes: true };
const wifi = { key: "wifi", label: "Wi-Fi", display: "Oui", onCard: false, yes: true };
const fullHd = { key: "resolution", label: "Résolution", display: "Full HD", onCard: true };
const model = (id: string, title: string, brand: string) => ({
  kind: "variant" as const,
  id,
  title,
  brand,
  attributes: [screenSize, smart, wifi, fullHd],
  required: [],
  version: 1,
});
const hisenseModel = model("var_hisense_43", "Hisense 43″ Smart TV Wi-Fi", "Hisense");
const tclModel = model("var_tcl_43", "TCL 43″ Smart TV Wi-Fi", "TCL");
const tvFamily = {
  kind: "family" as const,
  id: "fam_tv_43",
  title: "Téléviseur 43 pouces",
  attributes: [screenSize, smart, wifi],
  required: ["taille_ecran", "smart_tv", "wifi"],
  version: 1,
};

/** A suggestion of a missing product (part 4d), as handoff 3's part 1 F11, F12 and F26 to F28 draw it
 * for Ben: the television the catalog lacks, sent on 2 December at 10:10, Studio's question at
 * 11:00, his answer, and the product added at 12:00 as the TCL model, which has no approved
 * photograph yet (the labelled placeholder, FQ56). A refusal's reason is built from components. */
export const labSuggest = {
  id: "csg_tcl_43",
  name: "Téléviseur 43 pouces",
  brand: "TCL",
  details: "Smart TV de 43 pouces. Modèle à identifier.",
  /** Built from components: details with a seller's number, said before they go (T14). */
  withNumber: "Smart TV de 43 pouces, vue chez un vendeur au 70 12 34 56.",
  sentAt: "2026-12-02T10:10:00.000Z",
  question: "Ce téléviseur propose-t-il une connexion Wi-Fi\u00A0?",
  askedAt: "2026-12-02T11:00:00.000Z",
  answer: "Oui, le Wi-Fi est indiqué.",
  decidedAt: "2026-12-02T12:00:00.000Z",
  entry: tclModel,
  reason: "Ce modèle n’est pas vendu au Burkina Faso pour le moment.",
  /** The screens' now: after Studio decided. */
  now: "2026-12-02T12:10:00.000Z",
};

export const labFind = {
  words: "téléviseur 43",
  /** F04's words: a product the catalog doesn't hold yet. */
  noneWords: "TCL 43″ Smart TV Wi-Fi",
  results: [tvFamily, hisenseModel, tclModel],
  family: { ...tvFamily, variants: [hisenseModel, tclModel] },
  counts: { fam_tv_43: 3, var_hisense_43: 2, var_tcl_43: 2 },
  /** F05's kept time, and the phone's time a little later the same day. */
  keptAt: "2026-12-02T10:05:00.000Z",
  now: "2026-12-02T10:20:00.000Z",
};

/** B05 guided by Ben's words (Stage 2A slice 3), built from components until handoff 4's part 1
 * brings the frames: his words, and what Mon Bro understood of them, the family inferred, Full HD a
 * preference and Neuf each « À confirmer », one by default, and his 150 000 F CFA, private, to
 * confirm (T8, T67). */
const guideResolution = {
  type: "choice" as const,
  key: "resolution",
  label: "Résolution",
  value: "full_hd",
  display: "Full HD",
  on_card: true,
};
export const labGuide = {
  words: "télé 43 pouces smart wifi, full hd si possible, 150 000 maximum",
  /** B05 / Transcription: a synthetic transcript, as the speech provider might hear Ben's words. */
  heard: "télé 43 pouces smart avec le wifi pas plus de 150 000",
  /** B29 / Transcription vocale: when Ben consented. */
  consentedAt: "2026-12-02T10:05:00Z",
  rows: [
    { field: "product" as const, entry: tvFamily, entryId: tvFamily.id, version: 1, pending: true },
    {
      field: "requirement" as const,
      key: "resolution",
      label: "Résolution",
      display: "Full HD",
      importance: "preferred" as const,
      value: guideResolution,
      pending: true,
    },
    { field: "condition" as const, value: "new" as const, pending: true },
    { field: "quantity" as const, value: 1, pending: false },
    { field: "max_total_xof" as const, value: 150_000, pending: true },
  ],
  /** The question of a preference: the schema's choices, and "Je ne sais pas". */
  question: {
    kind: "choice" as const,
    key: "resolution",
    label: "Résolution",
    options: [
      { value: "hd", label: "HD" },
      { value: "full_hd", label: "Full HD" },
      { value: "uhd_4k", label: "4K" },
    ],
    skippable: true,
  },
  /** The server's wait after too many messages, in seconds, as handoff 4's part 1 F09 shows it. */
  wait: 42,
  /** M07 / Recherche guidée and its voice (Stage 2A slice 5), as F21 to F24 draw Wend Électronique's
   * words: the shop's search, and what the speech provider might hear. */
  proWords: "télé hisense 43 smart",
  proHeard: "télé hisense 43 smart",
  /** M07 / À confirmer (FQ99's default): the category understood from the words, and the brand
   * heard in a recording, each waiting for the shop's tap (ai §11.2; T70). */
  proPending: [
    {
      id: "category",
      row: { field: "category" as const, name: "Téléviseurs" },
      confirm: { kind: "category" as const, category_id: "cat_tv" },
      clear: { kind: "clear" as const, field: "category" as const },
    },
    {
      id: "brand",
      row: { field: "brand" as const, brand: "Hisense" },
      confirm: { kind: "brand" as const, brand: "Hisense" },
      clear: { kind: "clear" as const, field: "brand" as const },
    },
  ],
};

/** B06's data (slice 4b), as handoff 3's part 1 F06 to F10 draw the composer for Ben: the family
 * "Téléviseur 43 pouces", its screen size, Smart TV and Wi-Fi fixed; the resolution a preference
 * answered "Je ne sais pas"; Neuf, 1, no warranty asked, alternatives welcome, his own words and a
 * private 150 000 F CFA. A model chosen instead (built from components) is the Hisense, which
 * states no resolution (F03's "Non renseignée"). */
const composeScreen = {
  type: "number" as const,
  key: "taille_ecran",
  label: "Taille d’écran",
  display: "43 pouces",
  value: 43,
};
const composeSmart = { type: "boolean" as const, key: "smart_tv", label: "Smart TV", display: "Oui", value: true };
const composeWifi = { type: "boolean" as const, key: "wifi", label: "Wi-Fi", display: "Oui", value: true };
const resolution = {
  type: "choice" as const,
  key: "resolution",
  label: "Résolution",
  choices: [
    { value: "hd", label: "HD" },
    { value: "full_hd", label: "Full HD" },
    { value: "uhd_4k", label: "4K" },
  ],
};
/** The screen size as the category's schema asks it, for a family that requires it without
 * stating it (built from components). */
const composeSize = {
  type: "number" as const,
  key: "taille_ecran",
  label: "Taille d’écran",
  unit: "pouces",
  comparison: "equal" as const,
};
export const labCompose = {
  family: {
    kind: "family" as const,
    id: "fam_tv_43",
    title: "Téléviseur 43 pouces",
    version: 1,
    categoryId: "cat_tv",
    stated: [composeScreen, composeSmart, composeWifi],
    required: ["taille_ecran", "smart_tv", "wifi"],
    conditions: ["new" as const, "used" as const],
  },
  model: {
    kind: "variant" as const,
    id: "var_hisense_43",
    title: "Hisense 43″ Smart TV Wi-Fi",
    version: 1,
    categoryId: "cat_tv",
    brand: "Hisense",
    stated: [composeScreen, composeSmart, composeWifi],
    required: [],
    conditions: ["new" as const, "used" as const],
  },
  open: [resolution],
  /** The family that requires a screen size it doesn't state: the buyer answers it. */
  sizeAsked: {
    kind: "family" as const,
    id: "fam_tv_smart",
    title: "Téléviseur Smart TV Wi-Fi",
    version: 1,
    categoryId: "cat_tv",
    stated: [composeSmart, composeWifi],
    required: ["taille_ecran", "smart_tv", "wifi"],
    conditions: ["new" as const, "used" as const],
  },
  sizeOpen: [composeSize, resolution],
  terms: {
    entryId: "fam_tv_43",
    answers: {},
    condition: "new" as const,
    quantity: "1",
    warranty: "not_needed" as const,
    alternatives: true,
    description: "Je cherche un téléviseur neuf de 43 pouces, Smart TV avec Wi-Fi.",
    budget: "150000",
    budgetFor: "1",
    photoId: null,
  },
  /** F07's kept time, and the phone's time a little later the same day. */
  keptAt: "2026-12-02T10:05:00.000Z",
  now: "2026-12-02T10:20:00.000Z",
};

/** B07 and B08's data (slice 4c), as handoff 3's part 1 F13 to F25 draw them for Ben: his request
 * for "Téléviseur 43 pouces" (`labCompose`), in Mes zones Gounghin, Pissy and Patte d’Oie, which 3
 * branches can answer; Ouaga 2000 added for this request alone (F14, then 4); published on
 * 2 December at 10 h, so it expires on the 9th at 10 h; 150 000 F CFA private. F17's description
 * holds the fixtures' own phone number. Closed on the 2nd at 14:10 with 2 offers (F23); read again
 * past its expiry on the 9th at 10:05 (F24). */
const ouaga2000 = { id: "zone_ouaga_2000", name: "Ouaga 2000" };
const published = "2026-12-02T10:00:00.000Z";
const expires = "2026-12-09T10:00:00.000Z";
export const labPublish = {
  city: "Ouagadougou",
  defaults: [gounghin, pissy, patteDoie],
  added: [ouaga2000],
  others: [ouaga2000],
  serverTime: published,
  contact: "Smart TV 43 pouces avec Wi-Fi. Contactez-moi au +226 00 00 00 27.",
};
export const labMine = {
  intent: {
    id: "int_tv43_a",
    // The request's short reference (FQ48); the frames draw the illustrative « RCH-4827 ».
    reference: "RCH7-K4TX",
    state: "active" as const,
    revision: 1,
    product: {
      kind: "family" as const,
      entry_id: "fam_tv_43",
      version: 1,
      title: "Téléviseur 43 pouces",
      archived: false,
    },
    requirements: [],
    condition: "new" as const,
    quantity: 1,
    max_total_xof: 150_000,
    zones: [gounghin, pissy, patteDoie],
    description: "Je cherche un téléviseur neuf de 43 pouces, Smart TV avec Wi-Fi.",
    accepts_alternatives: true,
    warranty: "not_needed" as const,
    photos: [],
    eligible_branches: 3,
    offers_received: 0,
    version: 1,
    expires_at: expires,
    created_at: published,
    updated_at: published,
    server_time: "2026-12-02T10:20:00.000Z",
  },
  closedAt: "2026-12-02T14:10:00.000Z",
  expiredRead: "2026-12-09T10:05:00.000Z",
  /** Part 4e: F25's reopening on the 9th at 10:05, for seven days; and an extension asked on the
   * 2nd at 14 h, for seven days from then (handoff 4's part 4 F15). */
  reopenedAt: "2026-12-09T10:05:00.000Z",
  reopenedUntil: "2026-12-16T10:05:00.000Z",
  extendedRead: "2026-12-02T14:00:00.000Z",
  extendedUntil: "2026-12-09T14:00:00.000Z",
  /** B08's list, as handoff 4's part 4 F01 and F02 draw it: the television in progress with
   * 2 offers; in its history, a fan closed, a television expired with no offer, a Hisense fulfilled
   * and a TCL removed by Mon Bro. */
  items: [
    {
      id: "int_tv43_a",
      state: "active" as const,
      title: "Téléviseur 43 pouces",
      quantity: 1,
      offersReceived: 2,
      expiresAt: expires,
      updatedAt: published,
    },
    {
      id: "int_ventilo",
      state: "closed" as const,
      title: "Ventilateur sur pied",
      quantity: 1,
      offersReceived: 1,
      expiresAt: "2026-12-05T08:00:00.000Z",
      updatedAt: "2026-11-30T16:45:00.000Z",
    },
    {
      id: "int_tv43_old",
      state: "expired" as const,
      title: "Téléviseur 43 pouces",
      quantity: 1,
      offersReceived: 0,
      expiresAt: "2026-11-28T11:00:00.000Z",
      updatedAt: "2026-11-21T11:00:00.000Z",
    },
    {
      id: "int_hisense",
      state: "fulfilled" as const,
      title: "Hisense 43″ Smart TV Wi-Fi",
      quantity: 1,
      offersReceived: 2,
      expiresAt: "2026-12-06T09:00:00.000Z",
      updatedAt: "2026-12-01T15:00:00.000Z",
    },
    {
      id: "int_tcl",
      state: "removed" as const,
      title: "TCL 43″ Smart TV Wi-Fi",
      quantity: 1,
      offersReceived: 2,
      expiresAt: "2026-12-06T09:00:00.000Z",
      updatedAt: "2026-12-01T16:10:00.000Z",
    },
  ],
  listTime: "2026-12-02T10:20:00.000Z",
  /** B08 / Nouvelle offre, as F21 draws it: one of its 2 offers new, and a message from another shop. */
  news: {
    int_tv43_a: {
      offers: { count: 1, revised: 0, branch: { name: "Wend Électronique", zone: "Pissy" } },
      messages: { count: 1, branch: { name: "Maison Awa", zone: "Gounghin" } },
      at: "2026-12-02T10:20:00.000Z",
    },
  },
  /** Several of each, from several shops: 2 new, 1 changed since, 3 messages. */
  newsMany: {
    int_tv43_a: {
      offers: { count: 3, revised: 1, branch: null },
      messages: { count: 3, branch: null },
      at: "2026-12-02T10:20:00.000Z",
    },
  },
};

/** Demandes' data (slice 5), as handoff 3's part 2 F16 to F21 draw it at Maison Awa · Gounghin: Ben's
 * request for a 43-inch television, any brand, Smart TV and Wi-Fi required, new, quantity 1, which
 * reached the branch through its registered TCL (new, active, available); its offer at 135 000 F CFA
 * with 12 months' warranty, valid until 4 décembre à 18 h; the request expiring on 9 décembre à 10 h.
 * No budget, name or phone exists here (T8); the buyer's reference photo is shown by its labelled
 * private placeholder (no image is invented, FQ19). In the shapes src/api/leads.ts keeps. */
const leadTcl = labProducts.registered[0] ?? registration("bpr_tcl", tcl, "active", "available");
const leadMatch = { registration: leadTcl.id, variant: tcl, condition: "new" as const, alternative: false };
const leadRequirements = [
  { key: "ecran_pouces", label: "Écran", display: "43 pouces", importance: "required" as const },
  { key: "smart_tv", label: "Smart TV", display: "Oui", importance: "required" as const, yes: true },
  { key: "wifi", label: "Wi-Fi", display: "Oui", importance: "required" as const, yes: true },
  // F17's preference row ("Résolution · préférence"), with a value: a lead never carries "Je ne sais pas".
  { key: "resolution", label: "Résolution", display: "4K", importance: "preferred" as const },
];
const leadBase = {
  id: "int_tv43",
  // The request's short reference (FQ48), as the server draws one; the frames' « RCH-4827 » is an
  // illustration that the contract's pattern doesn't allow.
  reference: "RCH7-K4TX",
  state: "open" as const,
  quantity: 1,
  condition: "new" as const,
  zone: "Gounghin",
  expiresAt: "2026-12-09T10:00:00.000Z",
  receivedAt: "2026-12-02T08:40:00.000Z",
  requirements: leadRequirements,
  matches: [leadMatch],
};
const leadCard = (id: string, reference: string, title: string, more: object) => ({
  ...leadBase,
  id,
  reference,
  title,
  requirements: [],
  matches: [],
  ...more,
});
const leadDetail = {
  ...leadBase,
  revision: 1,
  product: { kind: "family" as const, title: "Téléviseur 43 pouces" },
  description: "Je cherche un téléviseur neuf de 43 pouces, Smart TV avec Wi-Fi.",
  acceptsAlternatives: true,
  warranty: "not_needed" as const,
  photos: [
    {
      id: "upl_tv43_reference",
      small: "",
      url: "",
      read: "2026-12-02T09:30:00.000Z",
    },
  ],
  offers: [] as { id: string; version: number; state: "sent" | "to_reconfirm" | "ended" }[],
  threadId: null as string | null,
  serverTime: "2026-12-02T09:30:00.000Z",
};
const leadOffer = {
  id: "off_tv43",
  version: 1,
  state: "sent" as const,
  intentId: "int_tv43",
  intentRevision: 1,
  variant: tcl,
  condition: "new" as const,
  alternative: false,
  quantity: 1,
  unitPrice: 135_000,
  fees: 0,
  total: 135_000,
  validUntil: "2026-12-04T18:00:00.000Z",
  warrantyMonths: 12,
  feeLines: [] as { label: string; amount: number }[],
  note: null,
  photoIds: [] as string[],
  sentAt: "2026-12-02T09:20:00.000Z",
  acceptedAt: null as string | null,
  previous: null as { version: number; total: number; quantity: number | null } | null,
  threadId: null as string | null,
  serverTime: "2026-12-02T09:30:00.000Z",
};
const leadFan = {
  registration: "bpr_ventilo",
  variant: { id: "var_ventilo_16", title: "Ventilateur sur pied 16\u00a0pouces", attributes: [] },
  condition: "new" as const,
  alternative: false,
};
export const labLeads = {
  registrations: labProducts.registered,
  serverTime: "2026-12-02T09:30:00.000Z",
  /** « Signaler cette demande » on F17's request (M05): a reason and its words, a request that isn't for
   * the shop, which takes none (FQ102), then each reported and thanked. */
  reporting: {
    open: leadBase.id,
    reason: "contact_details" as const,
    note: "La description contient un numéro de téléphone.",
  },
  reportingNotRelevant: { open: leadBase.id, reason: "not_relevant" as const },
  reported: { reported: [leadBase.id], thanked: leadBase.id, reason: "contact_details" as const },
  reportedNotRelevant: { reported: [leadBase.id], thanked: leadBase.id, reason: "not_relevant" as const },
  /** F16's card: open, nothing sent yet. */
  list: [{ ...leadBase, title: "Téléviseur 43 pouces" }],
  /** Part 6's F09: what each lead is now on its badge. The frame names the registration that matched on
   * the first card alone (the sample shop has no other television), so the others carry none. */
  states: [
    { ...leadBase, title: "Téléviseur 43 pouces", offerState: "sent" as const },
    leadCard("int_tv32", "B9DK-3TSN", "Téléviseur 32 pouces", { offerState: "to_reconfirm" as const, quantity: 2 }),
    leadCard("int_tv55", "H6PX-2CRV", "Téléviseur 55 pouces", { state: "paused" as const }),
    leadCard("int_tv40", "Z8LF-5GUY", "Téléviseur 40 pouces", {
      state: "ended" as const,
      offerState: "ended" as const,
    }),
  ],
  /** Two to answer still: nothing sent to the first; the shop's answer to the second has expired, and its buyer no longer
   * has it (ux §16). */
  lapsed: [
    leadCard("int_tv32", "B9DK-3TSN", "Téléviseur 32 pouces", { offerState: "expired" as const }),
    { ...leadBase, title: "Téléviseur 43 pouces" },
  ],
  /** F17: open, nothing sent yet. */
  open: leadDetail,
  /** Sent to the shops of a category this branch sells, by a buyer who takes no other product: it has nothing to offer
   * yet (ADR-094). */
  only: {
    ...leadDetail,
    product: { kind: "family" as const, title: "Téléviseur 43 pouces" },
    category: "Électronique",
    acceptsAlternatives: false,
    matches: [],
    photos: [],
    description: "",
  },
  /** A product the catalog doesn't know, in the buyer's own words, sent the same way: what the branch sells of that
   * category may do, or the product itself once it's added. */
  wanted: {
    ...leadDetail,
    product: { kind: "wanted" as const, title: "Moulin à maïs électrique" },
    category: "Électroménager",
    requirements: [],
    matches: [leadFan],
    description: "Pour un petit commerce, courant monophasé.",
    photos: [],
  },
  /** Shops listed it, all above what this buyer would pay: said, never the amount (T8). */
  cheaper: { ...leadDetail, cheaper: true },
  listCheaper: [
    { ...leadBase, title: "Téléviseur 43 pouces", cheaper: true },
    {
      ...leadBase,
      id: "int_moulin",
      reference: "K2MW-9QRT",
      title: "Moulin à maïs électrique",
      requirements: [],
      matches: [],
      category: "Électroménager",
    },
  ],
  /** F18: the request's version 2, for 2, after the offer for version 1. */
  reconfirm: {
    ...leadDetail,
    revision: 2,
    quantity: 2,
    offers: [{ id: "off_tv43", version: 1, state: "to_reconfirm" as const }],
  },
  /** F19: seen a minute after its expiry, by the server's time. */
  expired: { ...leadDetail, serverTime: "2026-12-09T10:01:00.000Z" },
  /** F20: answered. */
  answered: { ...leadDetail, offers: [{ id: "off_tv43", version: 1, state: "sent" as const }] },
  /** F21: ended, its offer readable. */
  closed: { ...leadDetail, state: "ended" as const, offers: [{ id: "off_tv43", version: 1, state: "ended" as const }] },
  /** "Demande en pause" (built from components). */
  paused: { ...leadDetail, state: "paused" as const },
  offer: leadOffer,
  offerToReconfirm: { ...leadOffer, state: "to_reconfirm" as const },
  offerEnded: { ...leadOffer, state: "ended" as const },
};

/** M06's data (slice 6a): F22's form as handoff 3's part 2 draws it (the stock confirmed,
 * 135 000 F CFA, 12 months, 24 hours), F37's counts for the TCL, the offer in the states drawn from
 * components, and Offres' list, newest sent first. */
const offerCard = (id: string, state: OfferStateWord, sentAt: string, more: object = {}) => ({
  id,
  version: 1,
  intentId: "int_tv43",
  state,
  variant: tcl,
  condition: "new" as const,
  alternative: false,
  quantity: 1,
  total: 135_000,
  validUntil: "2026-12-04T18:00:00.000Z",
  sentAt,
  ...more,
});
type OfferStateWord = "sent" | "to_reconfirm" | "declined" | "withdrawn" | "expired" | "ended" | "reserved";
export const labOffers = {
  fields: {
    registration: leadTcl.id,
    unitPrice: "135000",
    fees: "0",
    warranty: "12",
    validity: "day",
  },
  stock: {
    variant: { id: tcl.id, label: tcl.title },
    condition: "new" as const,
    counts: { on_hand: 50, free: 15, reserved: 5, pooled: 30 },
    version: 3,
    updated_at: "2026-12-02T08:00:00.000Z",
  },
  declined: { ...leadOffer, state: "declined" as const },
  withdrawn: { ...leadOffer, state: "withdrawn" as const },
  /** F24: its second version, sent at 13:05 (the frame names no sending time), reserved by the buyer. */
  accepted: {
    ...leadOffer,
    state: "reserved" as const,
    version: 2,
    sentAt: "2026-12-02T13:05:00.000Z",
    acceptedAt: "2026-12-02T13:40:00.000Z",
    previous: { version: 1, total: 140_000, quantity: 1 },
    serverTime: "2026-12-02T13:45:00.000Z",
  },
  /** Its first version reserved. */
  reserved: { ...leadOffer, state: "reserved" as const, acceptedAt: "2026-12-02T09:40:00.000Z" },
  /** Part 6's F17: a few minutes after 4 December at 18 h, its request still open. */
  expired: { ...leadOffer, state: "expired" as const, serverTime: "2026-12-04T18:05:00.000Z" },
  expiredLead: { ...labLeads.answered, serverTime: "2026-12-04T18:05:00.000Z" },
  list: [
    offerCard("off_tv43", "sent", "2026-12-02T09:20:00.000Z"),
    offerCard("off_tv32", "to_reconfirm", "2026-12-02T08:55:00.000Z", {
      intentId: "int_tv32",
      variant: hisense,
      total: 249_000,
    }),
    offerCard("off_tv50", "declined", "2026-12-01T17:10:00.000Z", { intentId: "int_tv50" }),
    offerCard("off_tv40", "withdrawn", "2026-12-01T11:00:00.000Z", { intentId: "int_tv40" }),
    offerCard("off_tv55", "expired", "2026-11-30T15:30:00.000Z", {
      intentId: "int_tv55",
      validUntil: "2026-12-01T15:00:00.000Z",
    }),
  ],
};

/** M06's guided offer (Stage 2A slice 6), as handoff 4's part 1 F26 to F29 draw it at Maison Awa ·
 * Gounghin: the shop's words for its TCL on Ben's lead, and the values the session proposes, each to
 * confirm (the contract's `OfferGuidanceDraft`): 135 000 F CFA, 12 months, valid until 4 December at
 * 18 h. No fee, no note: the session never proposes them (T67). */
export const labOfferGuide = {
  words: "TCL 43 pouces neuf à 135 000, garantie 12 mois, valable jusqu’au 4 décembre 18 h",
  draft: {
    registration_id: { value: leadTcl.id, source: "inferred" as const, confirmation_required: true },
    unit_price_xof: { value: 135_000, source: "explicit" as const, confirmation_required: true },
    warranty_months: { value: 12, source: "explicit" as const, confirmation_required: false },
    valid_until: { value: "2026-12-04T18:00:00Z", source: "explicit" as const, confirmation_required: true },
  },
};

/** B09's data (slice 6b), as handoff 0's F03 and handoff 3's part 1 F29 to F34 draw Ben's comparison
 * for his television: the Hisense at Wend Électronique · Pissy for 125 000 F CFA with 6 months, and
 * the TCL at Maison Awa · Gounghin for 135 000 F CFA with 12 months, both new, without fees and
 * valid until 4 December at 18 h, read on 2 December at 10:20, in the shapes src/api/matches.ts
 * keeps. F30 offers the TCL in place of the Hisense; F31's request asks for 2 since 13:30; F33's
 * Hisense went to 135 000 F CFA at 13:40; F34 reads it after its validity. No photo of the actual
 * item: the labelled missing-photo state (FQ19, FQ56). */
const wendPissy = { id: "br_wend_pissy", name: "Wend Électronique", zone: "Pissy" };
const awaBranch = { id: "br_maison_awa_gounghin", name: "Maison Awa", zone: "Gounghin" };
/** Maison Awa's other branch (part 6d, part 2): it writes from its lead, before any offer. */
const boutiquePissy = { id: "br_boutique_awa_pissy", name: "Boutique Awa", zone: "Pissy" };
const theirTerms = (variant: typeof hisenseModel, total: number, warrantyMonths: number) => ({
  variant,
  condition: "new" as const,
  alternative: false,
  unitPrice: total,
  fees: [] as { label: string; amount: number }[],
  total,
  validUntil: "2026-12-04T18:00:00.000Z",
  warrantyMonths,
});
type TheirState = "active" | "to_reconfirm" | "withdrawn" | "expired" | "declined" | "reserved" | "suspended";
const theirOffer = (
  id: string,
  branch: typeof wendPissy,
  terms: ReturnType<typeof theirTerms>,
  receivedAt: string,
) => ({
  ...terms,
  id,
  version: 1,
  intentId: "int_tv43_a",
  intentRevision: 1,
  branch,
  quantity: 1,
  photos: [] as { id: string; small: string; url: string; read: string }[],
  state: "active" as TheirState,
  receivedAt,
  revisedAt: null as string | null,
  previous: null as (ReturnType<typeof theirTerms> & { version: number; quantity: number | null }) | null,
  threadId: null as string | null,
  storefrontId: `bq_${branch.id}` as string | null,
});
const hisenseOffer = theirOffer(
  "off_tv43_wend",
  wendPissy,
  theirTerms(hisenseModel, 125_000, 6),
  "2026-12-02T09:10:00.000Z",
);
const tclOffer = theirOffer("off_tv43_awa", awaBranch, theirTerms(tclModel, 135_000, 12), "2026-12-02T09:40:00.000Z");
const compareRequest = {
  reference: "RCH7-K4TX",
  title: "Téléviseur 43 pouces",
  kind: "family" as "family" | "variant",
  entryId: tvFamily.id,
  revision: 1,
  quantity: 1,
};
/** The Hisense asked for by its exact model, no frame drawing it: two other shops have it too (the
 * comparison can be put in order from three offers, and no card names the product), or one of them
 * offers the TCL in its place while the other's offer has expired. */
const exactRequest = {
  ...compareRequest,
  title: hisenseModel.title,
  kind: "variant" as const,
  entryId: hisenseModel.id,
};
const awaHisense = theirOffer(
  "off_tv43_awa_hisense",
  awaBranch,
  theirTerms(hisenseModel, 135_000, 12),
  "2026-12-02T09:40:00.000Z",
);
const boutiqueHisense = theirOffer(
  "off_tv43_boutique",
  boutiquePissy,
  theirTerms(hisenseModel, 129_000, 0),
  "2026-12-02T10:05:00.000Z",
);
/** A private photo as the Lab has it, with no address: its place shows its label (T71). */
export const labPhoto = {
  id: "upl_actual_item",
  small: "",
  url: "",
  read: "2026-12-02T09:30:00.000Z",
};

/** A product with four photos, as its own page draws them: the main one, two others of it, one of its like (T71). */
export const labPhotos = {
  buyer: (["exact", "exact", "exact", "representative"] as const).map((kind) => ({
    kind,
    alt: "Ventilateur sur pied 16 pouces",
    thumb: "",
    card: "",
    wide: "",
  })) satisfies BuyerImage[],
  shop: (["exact", "exact", "exact", "representative"] as const).map((kind) => ({
    kind,
    alt: "TCL 43″ Smart TV Wi-Fi",
    url: "",
    large: "",
  })),
};

export const labCompare = {
  now: "2026-12-02T10:20:00.000Z",
  budget: { amount: 150_000, quantity: 1 },
  request: compareRequest,
  offers: [hisenseOffer, tclOffer],
  exactRequest,
  three: [hisenseOffer, awaHisense, boutiqueHisense],
  mixed: [
    hisenseOffer,
    { ...tclOffer, alternative: true },
    { ...boutiqueHisense, validUntil: "2026-12-02T10:00:00.000Z" },
  ],
  /** F30: the TCL, for a request that named the Hisense and welcomes alternatives. */
  alternativeRequest: exactRequest,
  alternative: { ...tclOffer, alternative: true },
  /** F31: the request edited to 2 articles; both offers wait for their shop. */
  edited: { ...compareRequest, revision: 2, quantity: 2 },
  editedBudget: { amount: 150_000, quantity: 2 },
  waiting: [hisenseOffer, tclOffer].map((one) => ({ ...one, state: "to_reconfirm" as const })),
  /** F32: the Hisense withdrawn after the edit; built from components, declined by Ben. */
  withdrawn: { ...hisenseOffer, state: "withdrawn" as TheirState },
  declined: { ...hisenseOffer, state: "declined" as TheirState },
  pictured: { ...hisenseOffer, photos: [labPhoto, { ...labPhoto, id: "upl_actual_item_2" }] },
  /** F33: the Hisense revised at 13:40, read at 13:45. */
  revised: {
    ...hisenseOffer,
    ...theirTerms(hisenseModel, 135_000, 6),
    version: 2,
    revisedAt: "2026-12-02T13:40:00.000Z",
    previous: { ...theirTerms(hisenseModel, 125_000, 6), version: 1, quantity: 1 },
  },
  revisedNow: "2026-12-02T13:45:00.000Z",
  /** F34: read on 4 December at 18:05, five minutes after its validity. */
  expiredNow: "2026-12-04T18:05:00.000Z",
};

/** B22's data (slice 7a), as handoff 3's part 1 F37 to F43 draw Ben's reservation of the Hisense at
 * Wend Électronique · Pissy: reviewed and reserved on 2 December at 14 h, to collect before 3 December
 * at 14 h, 125 000 F CFA paid at the counter and nothing before; read at 14:05. F40: the Hisense went
 * to 135 000 F CFA before he reserved; F42: its last unit went first. F39 reads it at 14:01 on
 * 3 December; F41 after Ben cancelled it; F43 after Wend Électronique was suspended. The request,
 * valid until 9 December at 10 h, may resume. In the shapes src/api/reservations.ts keeps; the
 * reference is the contract's pattern, not F39's « R-3218 ». */
const wendPickup = {
  address: "Pissy · rue du marché · Ouagadougou",
  landmark: "rue du marché",
  hours: (["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const).map((day) => ({
    day,
    opens: "08:00",
    closes: "18:00",
  })),
};
const reservedProduct = { variant: hisenseModel, condition: "new" as const, alternative: false };
const reservePreview = {
  branch: wendPissy,
  product: reservedProduct,
  quantity: 1,
  total: 125_000,
  amountDue: 125_000,
  deadline: "2026-12-03T14:00:00.000Z",
  pickup: wendPickup,
  serverTime: "2026-12-02T14:00:00.000Z",
};
const benReservation = {
  id: "res_tv43_wend",
  reference: "R3K8-4TXD",
  state: "reserved" as "reserved" | "cancelled" | "expired" | "collected" | "resolved",
  branch: wendPissy,
  product: reservedProduct,
  quantity: 1,
  total: 125_000,
  amountDue: 125_000,
  deadline: "2026-12-03T14:00:00.000Z",
  onHold: false,
  version: 1,
  offer: { id: hisenseOffer.id, intentId: "int_tv43_a" },
  unitPrice: 125_000,
  fees: [] as { label: string; amount: number }[],
  pickup: wendPickup,
  standing: "active" as "active" | "suspended",
  threadId: "thr_tv43_wend" as string | null,
  storefrontId: `bq_${wendPissy.id}` as string | null,
  purchaseId: "pur_tv43_wend",
  serverTime: "2026-12-02T14:05:00.000Z",
};
export const labReserve = {
  now: "2026-12-02T14:00:00.000Z",
  offer: hisenseOffer,
  preview: reservePreview,
  /** F40: the Hisense at 135 000 F CFA since 13:55, Ben having seen 125 000 F CFA on B09. */
  revised: {
    ...hisenseOffer,
    ...theirTerms(hisenseModel, 135_000, 6),
    version: 2,
    revisedAt: "2026-12-02T13:55:00.000Z",
    previous: { ...theirTerms(hisenseModel, 125_000, 6), version: 1, quantity: 1 },
  },
  revisedPreview: { ...reservePreview, total: 135_000, amountDue: 135_000 },
  seenTotal: 125_000,
  reservation: benReservation,
  readAt: "2026-12-02T14:05:00.000Z",
  /** F39: read a minute after its deadline. */
  expiredAt: "2026-12-03T14:01:00.000Z",
  /** F41: cancelled by Ben at 15 h, read then. */
  cancelled: { ...benReservation, state: "cancelled" as const, version: 2, serverTime: "2026-12-02T15:00:00.000Z" },
  cancelledAt: "2026-12-02T15:00:00.000Z",
  /** F43: Wend Électronique suspended since; still to collect until its deadline (FQ46). */
  suspended: { ...benReservation, standing: "suspended" as const },
  request: { state: "active" as const, expiresAt: "2026-12-09T10:00:00.000Z", title: "Téléviseur 43 pouces" },
};

/** A variant as the list keeps its photo (src/api/reservations.ts `ownReservation`): the fixtures'
 * have none, so the card shows the labelled placeholder (FQ19, FQ56). */
const listPhoto = (variant: { id: string; title: string }) => ({
  kind: "variant" as const,
  id: variant.id,
  title: variant.title,
  attributes: [],
  required: [],
});

/** « Ma réservation » with its code (slice 8a), as handoff 3's part 1 F44 to F48 draw it: Ben's Hisense at Wend
 * Électronique · Pissy, to collect before 3 December at 14 h. Read at 11 h (F44, the code shown after
 * the check, and before it: D5), a minute after its deadline (F45), handed over at 12 h (F46), held
 * by a case (F47), and opened offline at 11 h after a refresh at 10:55 (F48). The code is visibly
 * fictional, as handoff 3 drew it (T13). */
export const labPickup = {
  reservation: benReservation,
  readyAt: "2026-12-03T11:00:00.000Z",
  code: "000027",
  expiredAt: "2026-12-03T14:01:00.000Z",
  collected: { ...benReservation, state: "collected" as const, version: 2, serverTime: "2026-12-03T12:05:00.000Z" },
  handedOverAt: "2026-12-03T12:00:00.000Z",
  collectedAt: "2026-12-03T12:05:00.000Z",
  held: { ...benReservation, onHold: true, version: 2, serverTime: "2026-12-03T11:15:00.000Z" },
  cancelled: { ...benReservation, state: "cancelled" as const, version: 2 },
  heldAt: "2026-12-03T11:15:00.000Z",
  refreshedAt: "2026-12-03T10:55:00.000Z",
  offlineAt: "2026-12-03T11:00:00.000Z",
};

/** B24 / Mon reçu (slice 8c), as handoff 3's part 1 F49 and F50 draw it: Ben's Hisense handed over at
 * Wend Électronique · Pissy on 3 December at 12 h, 125 000 F CFA paid at the counter against the shop's
 * receipt A-3218 and nothing online; read at 12:05 (F49), and with Ben's review of 12:10 read at 12:15
 * (F50). Built from components: the same review hidden by Studio (FQ91), answered by the shop that
 * evening, and a purchase that can't be reviewed (FQ87). In the shape src/api/receipt.ts keeps. */
const benPurchase = {
  id: "pur_tv43_wend",
  reference: "R3K8-4TXD",
  state: "collected" as "ready" | "collected" | "cancelled",
  onHold: false,
  reservationId: "res_tv43_wend",
  paymentId: null as string | null,
  receipt: {
    product: { variant: hisenseModel, condition: "new" as const },
    quantity: 1,
    branch: { name: wendPissy.name, zone: wendPissy.zone },
    warrantyMonths: 6,
    fees: [] as { label: string; amount: number }[],
    total: 125_000,
    paidAtCounter: 125_000,
    paidOnline: 0,
    outstanding: 0,
    counterReference: "A-3218" as string | null,
    handedOverAt: "2026-12-03T12:00:00.000Z",
  },
  review: null as {
    ratings: { priceCompliance: number; accuracy: number; availability: number; service: number; collection: number };
    text: string | null;
    month: string;
    createdAt: string;
    hidden: boolean;
    response: { text: string; respondedAt: string } | null;
  } | null,
  reviewable: true,
  serverTime: "2026-12-03T12:05:00.000Z",
};
const benReview = {
  ratings: { priceCompliance: 5, accuracy: 5, availability: 4, service: 5, collection: 4 },
  text: "Produit conforme, retrait bien organisé." as string | null,
  month: "2026-12",
  createdAt: "2026-12-03T12:10:00.000Z",
  hidden: false,
  response: null as { text: string; respondedAt: string } | null,
};
const reviewedPurchase = {
  ...benPurchase,
  review: benReview,
  reviewable: false,
  serverTime: "2026-12-03T12:15:00.000Z",
};
export const labReceipt = {
  purchase: benPurchase,
  readAt: "2026-12-03T12:05:00.000Z",
  /** F49 filled in: Ben's five scores and his words, before « Publier mon avis ». */
  ratings: benReview.ratings,
  text: "Produit conforme, retrait bien organisé.",
  /** The same words with a number in them, which the server refuses (T13): synthetic, as T60 asks. */
  refusedText: "Produit conforme. Appelez-moi au 00 00 00 27.",
  reviewed: reviewedPurchase,
  reviewedAt: "2026-12-03T12:15:00.000Z",
  hidden: { ...reviewedPurchase, review: { ...benReview, hidden: true }, serverTime: "2026-12-04T09:00:00.000Z" },
  hiddenAt: "2026-12-04T09:00:00.000Z",
  answered: {
    ...reviewedPurchase,
    review: {
      ...benReview,
      response: {
        text: "Merci pour votre avis. Toute l’équipe de Wend Électronique vous attend pour vos prochains achats.",
        respondedAt: "2026-12-03T17:30:00.000Z",
      },
    },
    serverTime: "2026-12-03T18:00:00.000Z",
  },
  answeredAt: "2026-12-03T18:00:00.000Z",
  notReviewable: { ...benPurchase, reviewable: false },
  /** Handoff 4's part 5 F11: the same Hisense with the offer's one fee, « Installation » at
   * 5 000 F CFA, in the 130 000 F CFA paid at the counter, and a year's warranty (its notes: the
   * brief's one fee prevails over the two the build's shot had). */
  withFees: {
    ...benPurchase,
    receipt: {
      ...benPurchase.receipt,
      warrantyMonths: 12,
      fees: [{ label: "Installation", amount: 5_000 }],
      total: 130_000,
      paidAtCounter: 130_000,
    },
  },
  /** The same purchase, its fee under a long label a shop may write (part 5's V02). */
  withLongFee: {
    ...benPurchase,
    receipt: {
      ...benPurchase.receipt,
      warrantyMonths: 12,
      fees: [{ label: "Installation et réglage du téléviseur", amount: 5_000 }],
      total: 130_000,
      paidAtCounter: 130_000,
    },
  },
};
/** B31 · La boutique (slice 9), as handoff 3's part 1 F56 to F59 draw it: Maison Awa's Gounghin branch,
 * open from Monday to Saturday, and its Pissy one; the prices of the day (F56) and what the frames say
 * of prices and stock wait for Stage 3. */
const awaFront = {
  public_id: "bq_awa_gounghin",
  business_name: "Maison Awa",
  name: "Maison Awa",
  locality: { id: "loc_ouagadougou", name: "Ouagadougou" },
  zone: { id: "zone_gounghin", name: "Gounghin" },
  address: "Avenue du marché",
  landmark: "face au grand portail",
  hours: (["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const).map((day) => ({
    day,
    opens: "08:00",
    closes: "18:00",
  })),
  category_ids: ["cat_electronique", "cat_maison"],
  standing: "verified" as "verified" | "restricted" | "closed",
};
const awaPissyShop = { publicId: "bq_awa_pissy", name: "Maison Awa", zone: "Pissy", standing: "verified" as const };
const awaGounghinShop = {
  publicId: "bq_awa_gounghin",
  name: "Maison Awa",
  zone: "Gounghin",
  standing: "verified" as const,
};
const awaShop = {
  front: awaFront,
  photos: [] as { small: string; large: string }[],
  categories: [
    { id: "cat_electronique", name: "Électronique" },
    { id: "cat_maison", name: "Maison" },
  ],
  products: [],
  productCount: 0,
  plans: [],
  others: [awaPissyShop],
  serverTime: "2026-12-02T08:40:00.000Z",
};
export const labShop = {
  shop: awaShop,
  /** F57: the Pissy branch, reached from Gounghin's page. */
  other: {
    ...awaShop,
    front: {
      ...awaFront,
      public_id: "bq_awa_pissy",
      zone: { id: "zone_pissy", name: "Pissy" },
      address: "Rue du marché",
    },
    others: [awaGounghinShop],
  },
  /** « Changer de succursale » pressed: a second branch welcomes no buyer for now. */
  several: {
    ...awaShop,
    others: [
      awaPissyShop,
      { publicId: "bq_awa_tampouy", name: "Maison Awa", zone: "Tampouy", standing: "closed" as const },
    ],
  },
  /** F58: Sunday 6 December. */
  sunday: { ...awaShop, serverTime: "2026-12-06T14:00:00.000Z" },
  closed: { ...awaShop, front: { ...awaFront, standing: "closed" as const } },
  restricted: { ...awaShop, front: { ...awaFront, standing: "restricted" as const } },
  review: {
    id: "rev_awa_a",
    ratings: { priceCompliance: 5, accuracy: 5, availability: 4, service: 5, collection: 4 },
    text: "Produit conforme, retrait bien organisé.",
    month: "2026-11",
    response: "Merci pour votre retour.",
  },
};

/** B30 / Assistance (slice 10), as handoff 3's part 1 F51 to F55 draw it: at Wend Électronique's counter
 * on 3 December, the television shown isn't the one Ben reserved. He opens a case at 11:10, its photo
 * arrives at 11:15, Mon Bro takes it at 11:30, cancels the reservation at 12:30 with nothing paid, and
 * he appeals at 13 h. Built from components: the case just sent, the appeal answered at 16 h, and a
 * case that ends with the pickup allowed again until 5 December. In the shape src/api/support.ts keeps. */
const benStatement = "Le produit présenté ne correspond pas à l’offre. Je n’ai pas accepté la remise.";
const benSteps: {
  kind:
    | "opened"
    | "evidence_added"
    | "buyer_message"
    | "taken"
    | "support_message"
    | "resolved"
    | "appealed"
    | "appeal_answered";
  at: string;
  text: string | null;
  photos: number;
}[] = [
  { kind: "opened", at: "2026-12-03T11:10:00.000Z", text: benStatement, photos: 0 },
  { kind: "evidence_added", at: "2026-12-03T11:15:00.000Z", text: null, photos: 1 },
  { kind: "taken", at: "2026-12-03T11:30:00.000Z", text: null, photos: 0 },
  {
    kind: "support_message",
    at: "2026-12-03T11:32:00.000Z",
    text: "Nous avons demandé les précisions nécessaires à la boutique.",
    photos: 0,
  },
  { kind: "resolved", at: "2026-12-03T12:30:00.000Z", text: null, photos: 0 },
  { kind: "appealed", at: "2026-12-03T13:00:00.000Z", text: null, photos: 0 },
  { kind: "appeal_answered", at: "2026-12-03T16:00:00.000Z", text: null, photos: 0 },
];
const benCase = {
  id: "cas_tv43_wend",
  reference: "C2XL-9PDF",
  kind: "pickup_problem" as const,
  state: "open" as "open" | "in_review" | "resolved" | "appealed",
  subject: {
    type: "reservation" as "reservation" | "purchase" | "intent",
    id: benReservation.id,
    reference: benReservation.reference as string | null,
    title: hisenseModel.title,
    branch: { name: wendPissy.name, zone: wendPissy.zone } as { name: string; zone: string } | null,
  },
  payment: null,
  statement: benStatement,
  photos: 0,
  onHold: true,
  history: benSteps.slice(0, 1),
  resolution: null as {
    outcome: "hold_lifted" | "reservation_cancelled" | "closed";
    message: string;
    decidedAt: string;
    newDeadline: string | null;
    money: { paidOnline: number; paidAtCounter: number; refundDue: number } | null;
  } | null,
  appeal: null as { statement: string; sentAt: string; answer: string | null; answeredAt: string | null } | null,
  openedAt: "2026-12-03T11:10:00.000Z",
  serverTime: "2026-12-03T11:12:00.000Z",
};
const benResolved = {
  ...benCase,
  state: "resolved" as const,
  photos: 1,
  onHold: false,
  history: benSteps.slice(0, 5),
  resolution: {
    outcome: "reservation_cancelled" as const,
    message: "Le produit ne correspondait pas à l’offre. L’achat n’a pas été remis.",
    decidedAt: "2026-12-03T12:30:00.000Z",
    newDeadline: null,
    money: { paidOnline: 0, paidAtCounter: 0, refundDue: 0 },
  },
  serverTime: "2026-12-03T12:35:00.000Z",
};
const benAppeal = {
  statement: "Je souhaite que les différences avec l’offre soient réexaminées.",
  sentAt: "2026-12-03T13:00:00.000Z",
  answer: null as string | null,
  answeredAt: null as string | null,
};
export const labSupport = {
  text: benStatement,
  opened: benCase,
  review: {
    ...benCase,
    state: "in_review" as const,
    photos: 1,
    history: benSteps.slice(0, 4),
    serverTime: "2026-12-03T11:35:00.000Z",
  },
  precision: "La boutique m’a présenté un modèle sans Wi-Fi.",
  resolved: benResolved,
  appealText: benAppeal.statement,
  appealed: {
    ...benResolved,
    state: "appealed" as const,
    history: benSteps.slice(0, 6),
    appeal: benAppeal,
    serverTime: "2026-12-03T13:05:00.000Z",
  },
  answered: {
    ...benResolved,
    history: benSteps,
    appeal: {
      ...benAppeal,
      answer: "Nous avons réexaminé ton dossier : la décision est maintenue. Aucun paiement n’a été fait.",
      answeredAt: "2026-12-03T16:00:00.000Z",
    },
    serverTime: "2026-12-03T16:05:00.000Z",
  },
  lifted: {
    ...benResolved,
    resolution: {
      ...benResolved.resolution,
      outcome: "hold_lifted" as const,
      message: "La boutique a retrouvé le modèle réservé. Tu peux le vérifier et le retirer.",
      newDeadline: "2026-12-05T18:00:00.000Z",
    },
  },
  /** Part 10b, Mes dossiers: Ben's case above, being examined; one about his removed request, its answer
   * written; and, decided, an earlier purchase's and one about nothing in particular. The last changed
   * first, as the server lists them. */
  list: [
    {
      id: benCase.id,
      reference: benCase.reference,
      kind: benCase.kind,
      state: "in_review" as const,
      subject: benCase.subject,
      payment: null,
      onHold: true,
      openedAt: benCase.openedAt,
    },
    {
      id: "cas_retiree",
      reference: "F6RW-3NKH",
      kind: "other" as const,
      state: "open" as const,
      subject: {
        type: "intent" as const,
        id: labMine.intent.id,
        reference: labMine.intent.reference,
        title: labMine.intent.product.title,
        branch: null,
      },
      payment: null,
      onHold: false,
      openedAt: "2026-12-02T16:20:00.000Z",
    },
    {
      id: "cas_ventilo",
      reference: "H8TD-5VQC",
      kind: "purchase_problem" as const,
      state: "resolved" as const,
      subject: {
        type: "purchase" as const,
        id: "pur_ventilo",
        reference: "N3VS-6GDL",
        title: "Ventilateur sur pied",
        branch: { name: wendPissy.name, zone: wendPissy.zone },
      },
      payment: null,
      onHold: false,
      openedAt: "2026-11-30T17:05:00.000Z",
    },
    {
      id: "cas_question",
      reference: "K2JP-6XRM",
      kind: "other" as const,
      state: "resolved" as const,
      subject: null,
      payment: null,
      onHold: false,
      openedAt: "2026-11-24T09:40:00.000Z",
    },
  ],
  listAt: "2026-12-03T11:35:00.000Z",
  /** « Contacter l’assistance » from B08 / Retirée: the request by its reference and product alone (T8). */
  request: { reference: labMine.intent.reference, title: labMine.intent.product.title },
  question: "Ma recherche a été retirée. Que dois-je changer pour la publier de nouveau ?",
};

/** B22 / Mes réservations and B04 / Retrait du jour (slice 7b), as handoff 3's part 1 F38 and F01 draw
 * them: Ben's Hisense at Wend Électronique · Pissy, to collect before 3 December at 14 h, read that
 * morning at 9 h. Built from components: the history (a reservation that lapsed, one cancelled, one
 * collected) with nothing to collect, and the list kept offline. */
const ownOf = (one: typeof benReservation) => ({
  id: one.id,
  reference: one.reference,
  state: one.state,
  branch: one.branch,
  title: one.product.variant.title,
  photo: listPhoto(one.product.variant),
  condition: one.product.condition as "new" | "used",
  quantity: one.quantity,
  amountDue: one.amountDue,
  deadline: one.deadline,
  onHold: one.onHold,
});
const benDue = ownOf(benReservation);
export const labMyReservations = {
  /** F01 and F38: the morning of the pickup. */
  now: "2026-12-03T09:00:00.000Z",
  due: [benDue],
  /** The history, newest first: the Hisense that lapsed on 3 December at 14 h, read at 15 h; a TCL at
   * Maison Awa cancelled on 1 December; a rice sack collected at Boutique Awa · Pissy on 28 November. */
  historyNow: "2026-12-03T15:00:00.000Z",
  history: [
    benDue,
    {
      ...benDue,
      id: "res_tv43_awa",
      reference: "M4PX-7KQD",
      state: "cancelled" as const,
      branch: awaBranch,
      title: tclModel.title,
      photo: listPhoto(tclModel),
      amountDue: 119_000,
      deadline: "2026-12-02T10:00:00.000Z",
      endedAt: "2026-12-01T16:20:00.000Z",
    },
    {
      ...benDue,
      id: "res_riz_awa_pissy",
      reference: "T2NV-9HRC",
      state: "collected" as const,
      branch: boutiquePissy,
      title: "Riz parfumé · sac de 25 kg",
      photo: listPhoto({ id: "var_riz_25", title: "Riz parfumé · sac de 25 kg" }),
      quantity: 2,
      amountDue: 0,
      deadline: "2026-11-29T18:00:00.000Z",
      endedAt: "2026-11-28T10:16:00.000Z",
    },
  ],
  /** Kept offline: the list read on 3 December at 8 h, shown at 9 h with no connection. */
  keptAt: "2026-12-03T08:00:00.000Z",
};

/** M12 · Réservations (slice 7c), as handoff 3's part 2 F28 and F29 draw them at Maison Awa ·
 * Gounghin, read on 2 December at 11 h: a cotton polo in size M reserved until 3 December at 14 h, and
 * another whose hold passed on 2 December at 10 h, its unit back in free stock. Built from components:
 * a reservation a support case holds, one whose line's stock falls short (spec §9), one the buyer
 * cancelled, one handed over, one a case closed; the list kept offline, or not read with nothing
 * kept; a link to a reservation the list doesn't hold. In the shape src/api/reservations.ts keeps. */
const shopPolo = {
  id: "res_polo_m_1",
  reference: "R3K8-4TXD",
  state: "reserved" as const,
  variantId: poloM.id,
  title: poloM.title,
  attributes: poloM.attributes,
  condition: "new" as const,
  quantity: 1,
  amountDue: 2_500,
  deadline: "2026-12-03T14:00:00.000Z",
  onHold: false,
  stockException: false,
  purchaseId: "pur_polo_m_1",
};
const shopPoloExpired = {
  ...shopPolo,
  id: "res_polo_m_2",
  purchaseId: "pur_polo_m_2",
  reference: "R3K7-9MWA",
  state: "expired" as const,
  deadline: "2026-12-02T10:00:00.000Z",
};
const shopHeld = {
  ...shopPolo,
  id: "res_polo_s_1",
  purchaseId: "pur_polo_s_1",
  reference: "H6PD-2QNC",
  attributes: poloS.attributes,
  onHold: true,
  deadline: "2026-12-02T09:00:00.000Z",
};
const shopShort = {
  ...shopPolo,
  id: "res_tcl_1",
  purchaseId: "pur_tcl_1",
  reference: "T9WX-3LBM",
  variantId: tcl.id,
  title: tcl.title,
  attributes: tcl.attributes,
  amountDue: 119_000,
  deadline: "2026-12-03T18:00:00.000Z",
  stockException: true,
};
export const labShopReservations = {
  now: "2026-12-02T11:00:00.000Z",
  /** One to collect, one expired. */
  list: [shopPolo, shopPoloExpired],
  /** F29: the expired one. */
  released: shopPoloExpired,
  /** A TCL whose line's count fell short, then one a case holds past its deadline (the case decides it). */
  exceptions: [shopShort, shopHeld],
  /** To hand over, then over: one expired, one its buyer cancelled, two polos handed over, one a case closed. */
  all: [
    shopPolo,
    shopShort,
    shopHeld,
    shopPoloExpired,
    { ...shopPoloExpired, id: "res_polo_m_3", reference: "C4ZN-8RTK", state: "cancelled" as const },
    {
      ...shopPolo,
      id: "res_polo_m_4",
      reference: "P2LQ-6VHD",
      state: "collected" as const,
      quantity: 2,
      amountDue: 0,
      deadline: "2026-12-01T18:00:00.000Z",
    },
    {
      ...shopPolo,
      id: "res_polo_s_2",
      reference: "K5RD-7WTB",
      attributes: poloS.attributes,
      state: "resolved" as const,
      deadline: "2026-11-30T18:00:00.000Z",
    },
  ],
  /** The cashier's Accueil with several to hand over: the nearest three. */
  several: [
    shopPolo,
    {
      ...shopPolo,
      id: "res_polo_m_5",
      reference: "K7VD-3WQN",
      quantity: 2,
      amountDue: 5_000,
      deadline: "2026-12-03T17:00:00.000Z",
    },
    {
      ...shopPolo,
      id: "res_polo_s_3",
      reference: "F5NB-8RJT",
      attributes: poloS.attributes,
      deadline: "2026-12-04T10:00:00.000Z",
    },
  ],
  /** Three a Plan d'offre made: one with nothing left to pay, one whose last day has passed. */
  plan: [
    { ...shopPolo, id: "res_fan_1", reference: "V2HM-5RDA", amountDue: 7_000, plan: { late: false, simulated: true } },
    { ...shopPolo, id: "res_fan_2", reference: "T4WB-8CNK", amountDue: 0, plan: { late: false, simulated: true } },
    {
      ...shopPolo,
      id: "res_fan_3",
      reference: "N6QC-2JXP",
      amountDue: 7_000,
      deadline: "2026-12-01T18:00:00.000Z",
      plan: { late: true, simulated: true },
    },
  ],
  /** Kept offline: the list read at 10 h 30, shown at 11 h with no connection. */
  keptAt: "2026-12-02T10:30:00.000Z",
};

/** M16 and M17 · the counter (slice 8b) at Maison Awa · Gounghin on 2 December at 15 h, as handoff 3's
 * part 2 F30 to F36 and handoff 0's F21 draw it: the polo in size M to hand over before 3 December at
 * 14 h, 2 500 F CFA to collect; one handed over at 14 h 10 by the cashier, the shop's receipt A-3218;
 * the polo in size S a case holds. Board items in src/api/purchases.ts `ShopPurchase`'s shape, the
 * counter's in `CounterPurchase`'s. No code anywhere (T13): the cashier types it. */
const counterReady = {
  id: "pur_polo_m_1",
  reference: "R3K8-4TXD",
  state: "ready" as const,
  title: poloM.title,
  attributes: poloM.attributes,
  condition: "new" as const,
  quantity: 1,
  amountDue: 2_500,
  onHold: false,
  deadline: "2026-12-03T14:00:00.000Z",
  handedOverAt: null,
};
const counterCollected = {
  ...counterReady,
  id: "pur_polo_m_0",
  reference: "A3K2-8QXF",
  state: "collected" as const,
  amountDue: 0,
  deadline: "2026-12-02T18:00:00.000Z",
  handedOverAt: "2026-12-02T14:10:00.000Z",
};
const counterHeld = {
  ...counterReady,
  id: "pur_polo_s_1",
  reference: "H6PD-2QNC",
  title: poloS.title,
  attributes: poloS.attributes,
  onHold: true,
  deadline: "2026-12-02T09:00:00.000Z",
};
const atCounter = {
  id: "pur_polo_m_1",
  reference: "R3K8-4TXD",
  state: "ready" as const,
  branch: { id: "br_awa_gounghin", name: "Maison Awa", zone: "Gounghin" },
  variantId: poloM.id,
  title: poloM.title,
  attributes: poloM.attributes,
  condition: "new" as const,
  quantity: 1,
  amountDue: 2_500,
  onHold: false,
  reservationId: "res_polo_m_1",
  deadline: "2026-12-03T14:00:00.000Z",
  receipt: null,
  handedOverBy: null,
  serverTime: "2026-12-02T15:00:00.000Z",
};
export const labCounter = {
  now: "2026-12-02T15:00:00.000Z",
  /** A purchase's card (src/pro/counterWords.ts): one to hand over, one handed over, one a case holds. */
  board: [counterReady, counterCollected, counterHeld],
  /** A reference no purchase of the branch has (part 6's R07). */
  missing: "W4M2-9KTC",
  /** M17: the polo in size M before its handover. */
  ready: atCounter,
  /** F35: handed over at 14 h 10 by the cashier, the shop's receipt A-3218. */
  collected: {
    ...atCounter,
    id: "pur_polo_m_0",
    reference: "A3K2-8QXF",
    state: "collected" as const,
    amountDue: 0,
    receipt: {
      paidAtCounter: 2_500,
      paidOnline: 0,
      handedOverAt: "2026-12-02T14:10:00.000Z",
      counterReceiptReference: "A-3218",
    },
    handedOverBy: "cashier" as const,
  },
  /** Remise suspendue: the polo in size S, a case holding it. */
  held: {
    ...atCounter,
    id: "pur_polo_s_1",
    reference: "H6PD-2QNC",
    title: poloS.title,
    attributes: poloS.attributes,
    onHold: true,
    reservationId: "res_polo_s_1",
    deadline: "2026-12-02T09:00:00.000Z",
  },
  /** F21: a code as the cashier typed it, and the shop's receipt number. Made up, nobody's (T13). */
  enteredCode: "123456",
  receiptNumber: "A-3218",
  /** F33: a code that doesn't match, as the cashier typed it. Made up, nobody's (T13). */
  typedCode: "000027",
  /** F36: the last try, at 14 h 10. */
  lastTry: "2026-12-02T14:10:00.000Z",
  /** Trop d’essais: the seconds the server gives to wait. */
  waitSeconds: 540,
};

const FAN = { title: "Ventilateur sur pied 16\u00a0pouces", attributes: [], condition: "new" as const, quantity: 1 };
const fanSale = {
  ...atCounter,
  ...FAN,
  id: "pur_ventilateur_1",
  reference: "R7M2-5QHD",
  variantId: "var_ventilateur_sur_pied",
  branch: { id: "br_boutique_a", name: "Boutique A", zone: "Gounghin" },
  amountDue: 7_000,
  reservationId: "res_ventilateur_1",
  deadline: "2026-12-12T18:00:00.000Z",
  serverTime: "2026-12-05T11:00:00.000Z",
  plan: { id: "cmp_ventilateur", finalPrice: 10_000, paidOnline: 3_000, late: false, simulated: true, ended: null },
};
const fanCard = {
  ...counterReady,
  ...FAN,
  id: fanSale.id,
  reference: fanSale.reference,
  amountDue: 7_000,
  deadline: fanSale.deadline,
  plan: { late: false, simulated: true },
};
/** What a Plan d'offre sold, at Boutique A · Gounghin on 5 December, 11 h (handoff 8's F17): 3 000 of the final 10 000
 * paid online and 7 000 to collect; one paid in full; one nobody came for, read after its last day. */
export const labPlanSales = {
  now: fanSale.serverTime,
  deposit: fanSale,
  inFull: {
    ...fanSale,
    id: "pur_ventilateur_2",
    reference: "T4WB-8CNK",
    amountDue: 0,
    plan: { ...fanSale.plan, paidOnline: 10_000 },
  },
  late: { ...fanSale, serverTime: "2026-12-14T09:00:00.000Z", plan: { ...fanSale.plan, late: true } },
  notSupplied: {
    ...fanSale,
    state: "cancelled" as const,
    amountDue: 0,
    plan: { ...fanSale.plan, ended: "not_supplied" as const },
  },
  takenBack: {
    ...fanSale,
    state: "cancelled" as const,
    amountDue: 0,
    plan: { ...fanSale.plan, ended: "payment_taken_back" as const },
  },
  collected: {
    ...fanSale,
    state: "collected" as const,
    amountDue: 0,
    receipt: {
      paidAtCounter: 7_000,
      paidOnline: 3_000,
      handedOverAt: "2026-12-05T11:00:00.000Z",
      counterReceiptReference: "A-3218",
    },
    handedOverBy: "cashier" as const,
  },
  lateBoard: [{ ...fanCard, plan: { late: true, simulated: true } }],
  reason: "Le ventilateur est arrivé cassé et je n’en ai plus.",
};

const pricesAt = "2026-12-02T09:10:00.000Z";

/** M04 · Accueil (slice 8d) at Maison Awa · Gounghin on 2 December, for its owner, read at 15 h: the
 * three lines handoff 0's F19 draws; all five (two pickups, a sale a case holds, a stock line short of
 * what it promised, three requests without an answer, an offer to reconfirm); nothing at all, read at
 * 08:40 as handoff 2's F12 draws it. The cashier's purchase to hand over is `labCounter`'s. */
export const labDashboard = {
  owner: ["manage_branches", "answer_requests", "adjust_stock", "confirm_pickups", "confirm_prices"],
  drawn: {
    pickups: 2,
    held: 0,
    stock: 1,
    leads: 3,
    offers: 0,
    prices: 0,
    asked: 0,
    questions: 0,
    serverTime: "2026-12-02T15:00:00.000Z",
  },
  some: {
    pickups: 2,
    held: 1,
    stock: 1,
    leads: 3,
    offers: 1,
    prices: 2,
    asked: 1,
    questions: 1,
    serverTime: "2026-12-02T15:00:00.000Z",
  },
  nothing: {
    pickups: 0,
    held: 0,
    stock: 0,
    leads: 0,
    offers: 0,
    prices: 0,
    asked: 0,
    questions: 0,
    serverTime: "2026-12-02T08:40:00.000Z",
  },
  /** Handoff 6's F13, Alimentation Wend · Pissy: Le Prix du Jour's two lines under the others. */
  prices: {
    pickups: 2,
    held: 0,
    stock: 1,
    leads: 3,
    offers: 0,
    prices: 2,
    asked: 1,
    questions: 0,
    serverTime: pricesAt,
  },
  /** For the finance role: the counts of the others aren't sent to it, and Mon Bro asks about a payout. */
  payoutQuestion: {
    pickups: null,
    held: null,
    stock: null,
    leads: null,
    offers: null,
    prices: null,
    asked: null,
    questions: 1,
    serverTime: "2026-12-08T10:00:00.000Z",
  },
  keptAt: "2026-12-02T14:30:00.000Z",
};

/** B09 / Conversation and M06 / Conversation (slice 6c), as handoff 3's part 1 F35 and F36 and part 2
 * F27 draw them: Ben asks Maison Awa · Gounghin about its TCL at 12:40 on 2 December, the branch
 * answers at 12:45, read at 12:50; F36 the question alone. Built from components: the thread read
 * only, a message Mon Bro hid, words that look like contact details, a send not confirmed. */
const threadLine = (id: string, author: "buyer" | "branch", body: string, sentAt: string, hidden = false) => ({
  id,
  author,
  // A hidden message comes without its words, on both sides (spec §19).
  body: hidden ? "" : body,
  hidden,
  sentAt,
});
const threadQuestion = threadLine(
  "msg_tv43_1",
  "buyer",
  "La garantie de 12 mois figure-t-elle sur le reçu ?",
  "2026-12-02T12:40:00.000Z",
);
const threadAnswer = threadLine(
  "msg_tv43_2",
  "branch",
  "Oui, la garantie de 12 mois sera indiquée sur votre reçu.",
  "2026-12-02T12:45:00.000Z",
);
export const labThread = {
  now: "2026-12-02T12:50:00.000Z",
  offer: { ...tclOffer, threadId: "thr_tv43_awa" },
  request: compareRequest,
  offersReceived: 2,
  answered: [threadQuestion, threadAnswer],
  waiting: [threadQuestion],
  hidden: [threadQuestion, threadLine("msg_tv43_2", "branch", "", "2026-12-02T12:45:00.000Z", true)],
  /** A number written out: said, never refused (the api lane's rule). */
  contact: "Vous pouvez m’appeler au 70 00 00 00 ?",
  /** M06's side: Maison Awa's own offer on the lead, as F27 draws it. */
  lead: leadDetail,
  leadOffer: { ...leadOffer, threadId: "thr_tv43_awa" },
  /** Part 6d, as handoff 4's part 3 draws it (F36 to F38): Ben opens the report of Maison Awa's
   * answer, no reason chosen yet; then reported and thanked; or sent with « Coordonnées personnelles »
   * and its comment, with no answer. Maison Awa reports Ben's question, « Autre motif » with its note
   * (built from components). */
  reporting: { open: threadAnswer.id },
  reportLost: {
    open: threadAnswer.id,
    reason: "contact_details" as const,
    note: "Ce message contient des coordonnées personnelles.",
  },
  reported: { reported: [threadAnswer.id], thanked: threadAnswer.id, reason: "contact_details" as const },
  proReporting: {
    open: threadQuestion.id,
    reason: "other" as const,
    note: "L’acheteur demande à payer en dehors de l’application.",
  },
  /** Part 6d, part 2: B08, read at 12:50, lists the request's three conversations as handoff 4's part
   * 4 F08 draws them, the newest message first: Maison Awa · Gounghin's on its offer (12:45); Wend
   * Électronique · Pissy's (11:05), closed since; then Boutique A · Gounghin's, opened from its lead
   * with no message yet (F08's branches, which replace the older « Boutique Awa » and « Kiosque
   * Ténin »). Listed out of order, as the contract promises none: B08 sorts them. */
  conversations: [
    {
      id: "thr_tv43_boutique_a",
      intentId: "int_tv43_a",
      branch: { id: "br_boutique_a_gounghin", name: "Boutique A", zone: "Gounghin" },
      state: "open" as const,
      lastMessageAt: null,
    },
    {
      id: "thr_tv43_wend",
      intentId: "int_tv43_a",
      branch: wendPissy,
      state: "read_only" as const,
      lastMessageAt: "2026-12-02T11:05:00.000Z",
    },
    {
      id: "thr_tv43_awa",
      intentId: "int_tv43_a",
      branch: awaBranch,
      state: "open" as const,
      lastMessageAt: threadAnswer.sentAt,
    },
  ],
  /** Maison Awa's message from its lead, opened by its thread with no offer (B09-conversation-sans-offre,
   * part 3's F39: Maison Awa · Gounghin, which corrects the older « Boutique Awa · Pissy »). */
  byThread: awaBranch,
  fromLead: [
    threadLine(
      "msg_tv43_3",
      "branch",
      "Bonjour, nous avons aussi ce téléviseur à Gounghin. Souhaitez-vous une offre ?",
      "2026-12-02T11:05:00.000Z",
    ),
  ],
  /** F34: Ben's second question, sent with no answer. */
  unconfirmed: "Est-elle livrée avec son support mural ?",
  /** Part 6d, part 3 (built from components; M06-conversation-sans-offre): Maison Awa · Gounghin
   * writes from its open lead before any offer (11:05), and Ben answers (11:20). */
  leadOpened: { ...leadDetail, threadId: "thr_tv43_awa" },
  proFromLead: [
    threadLine(
      "msg_tv43_4",
      "branch",
      "Bonjour, nous avons ce téléviseur en stock à Gounghin. Souhaitez-vous une offre ?",
      "2026-12-02T11:05:00.000Z",
    ),
    threadLine("msg_tv43_5", "buyer", "Oui, avec une garantie si possible.", "2026-12-02T11:20:00.000Z"),
  ],
};

/** M08 · Confirmer mes prix (Stage 3, slice 3), as handoff 6's F14 and F15 draw it: Alimentation Wend ·
 * Pissy on 2 December at 09:10, its rice and its oil past their 24 hours at 08:40, the 50 kg broken rice
 * seen until the next day at 08:10, the 25 kg one never priced. */
const packOf = (id: string, title: string) => ({ id, title, attributes: [] });
const inStock = (amount: number, expiresAt: string) => ({ availability: "in_stock" as const, amount, expiresAt });
const morning = "2026-12-02T08:40:00.000Z";
const tomorrow = "2026-12-03T08:10:00.000Z";
const rice25 = packOf("var_riz_parfume_25kg", "Riz parfumé · Marque du Marché · sac de 25\u00a0kg");
const oil5 = packOf("var_huile_5l", "Huile végétale · Marque du Marché · bidon de 5\u00a0L");
const broken50 = packOf("var_riz_brise_50kg", "Riz brisé · sac de 50\u00a0kg");
const broken25 = packOf("var_riz_brise_25kg", "Riz brisé · sac de 25\u00a0kg");
const riceLine = { variant: rice25, version: 3, last: inStock(14_000, morning), reason: "expired" as const };
const oilLine = { variant: oil5, version: 2, last: inStock(5_500, morning), reason: "expired" as const };
const brokenLine = { variant: broken50, version: 4, last: inStock(32_000, tomorrow) };
const neverLine = { variant: broken25, version: 0, reason: "never_priced" as const };
export const labPrices = {
  business: "Alimentation Wend",
  zone: "Pissy",
  now: pricesAt,
  /** F14. */
  morning: [riceLine, oilLine, brokenLine, neverLine],
  /** The oil not confirmed since 17 November: it isn't ticked for the shop, and says since when (FQ172). */
  old: [riceLine, brokenLine, { ...oilLine, last: inStock(5_500, "2026-11-18T09:00:00.000Z") }, neverLine],
  /** Back after three weeks: none is ticked, and the page says to tick those still right (FQ172). */
  allOld: [
    { ...riceLine, last: inStock(14_000, "2026-11-18T08:40:00.000Z") },
    { ...oilLine, last: inStock(5_500, "2026-11-18T09:00:00.000Z") },
  ],
  /** The rice as confirmed at 09:10 by a colleague, at another amount, while the oil was confirmed here. */
  partly: [
    { variant: rice25, version: 4, last: inStock(14_250, "2026-12-03T09:09:00.000Z") },
    { variant: oil5, version: 3, last: inStock(5_500, "2026-12-03T09:10:00.000Z") },
    brokenLine,
    neverLine,
  ],
  /** Each reason a price isn't seen. */
  notSeen: [
    {
      variant: rice25,
      version: 5,
      last: inStock(14_000, tomorrow),
      reason: "withdrawn" as const,
      withdrawn: "different_amount" as const,
    },
    { variant: broken50, version: 4, last: inStock(32_000, tomorrow), reason: "no_free_unit" as const },
    {
      variant: broken25,
      version: 2,
      last: { availability: "unavailable" as const, amount: 16_500, expiresAt: tomorrow },
      reason: "unavailable" as const,
    },
    { variant: oil5, version: 2, last: inStock(5_500, tomorrow), reason: "product_unavailable" as const },
  ],
  /** A shop with a long list: twelve products, named in this app's own test words. */
  long: [
    riceLine,
    oilLine,
    brokenLine,
    neverLine,
    ...["sucre", "lait en poudre", "farine de blé", "savon", "thé vert", "café soluble", "sel", "pâtes"].map(
      (name, index) => ({
        variant: packOf(`var_exemple_${String(index)}`, `Exemple · ${name}`),
        version: 1,
        last: inStock(1_000 + index * 250, tomorrow),
      }),
    ),
  ],
};

/** B10 and B11 · Le Prix du Jour (Stage 3, slice 4a), as handoff 6's F02 to F04 draw them: Gounghin and
 * Pissy on 2 December at 09:10, every price confirmed at 08:40. */
const dayEntry = (id: string, title: string) => ({ ...packOf(id, title), kind: "variant" as const, required: [] });
const dayPrice = (id: string, name: string, zone: typeof gounghin, amount: number) => ({
  id,
  version: 1,
  shop: { publicId: `sto_${id}`, name, zoneId: zone.id, zone: zone.name },
  amount,
  confirmedAt: "2026-12-02T08:40:00.000Z",
  expiresAt: "2026-12-03T08:40:00.000Z",
  reservable: false,
});
const dayRice = dayEntry(rice25.id, rice25.title);
const wendPrice = dayPrice("wend", "Alimentation Wend", pissy, 14_000);
const dayPrices = [
  wendPrice,
  // The one that counted its stock, as F03 draws it.
  { ...dayPrice("awa", "Maison Awa", gounghin, 14_500), reservable: true },
  dayPrice("a", "Boutique A", gounghin, 15_000),
];
const dayComparison = (prices: typeof dayPrices) => ({
  entry: dayRice,
  followed: true,
  mergedInto: null,
  shops: prices.length,
  highest: prices.at(-1)?.amount ?? null,
  prices,
  serverTime: pricesAt,
});
/** Trouve-moi ça as the founder approved it on 30 December 2026 (ADR-097; docs/plans/stage-6-app-listed-first.md):
 * Ben's television at 150 000 F CFA at most, read at 09:10 in Gounghin, Pissy and Patte d’Oie. Three shops list one at
 * that price or below; or the cheapest starts at 165 000; or none lists any. */
const listedAt = (
  id: string,
  shop: { name: string; zone: typeof gounghin },
  entry: typeof hisenseModel,
  amount: number,
  confirmedAt: string,
) => ({
  entry,
  price: {
    ...dayPrice(id, shop.name, shop.zone, amount),
    confirmedAt,
    expiresAt: new Date(Date.parse(confirmedAt) + 24 * 3_600_000).toISOString(),
    reservable: true,
  },
  total: amount,
});
const listedItems = [
  listedAt("lis_wend", { name: "Wend Électronique", zone: pissy }, hisenseModel, 125_000, "2026-12-02T08:40:00.000Z"),
  listedAt("lis_awa", { name: "Maison Awa", zone: gounghin }, tclModel, 135_000, "2026-12-02T09:05:00.000Z"),
  listedAt("lis_a", { name: "Boutique A", zone: gounghin }, hisenseModel, 148_000, "2026-12-01T17:30:00.000Z"),
];
export const labListed = {
  words: "Téléviseur 43 pouces",
  price: 150_000,
  zones: [gounghin.name, pissy.name, patteDoie.name],
  now: pricesAt,
  items: listedItems,
  /** Two of them: each under the total price. */
  two: listedItems.slice(0, 2).map((one) => ({ ...one, total: one.price.amount * 2 })),
  above: { lowest: 165_000 },
  /** The buyer's own words, for a product the catalog doesn't know. */
  wanted: "Moulin à maïs électrique",
  /** What the words found in the catalog, the television first. */
  matches: [labCompose.family, labCompose.model],
};

export const labDay = {
  zones: [gounghin.name, pissy.name],
  now: pricesAt,
  packs: [
    { entry: dayRice, shops: 3, lowest: wendPrice },
    { entry: dayEntry(oil5.id, oil5.title), shops: 2, lowest: { ...wendPrice, amount: 5_500 } },
    { entry: dayEntry(broken25.id, broken25.title), shops: 1, lowest: { ...wendPrice, amount: 16_500 } },
    { entry: dayEntry(broken50.id, broken50.title), shops: 1, lowest: { ...wendPrice, amount: 32_000 } },
    { entry: dayEntry("var_riz_grain_dor", "Riz brisé · Grain d’Or · sac de 25\u00a0kg"), shops: 0, lowest: null },
    {
      entry: dayEntry("var_farine_50kg", "Farine de blé · Marque du Marché · sac de 50\u00a0kg"),
      shops: 0,
      lowest: null,
    },
  ],
  /** « Le riz en sac de vingt-cinq kilos », said aloud, and the brands of the rice found. */
  said: ["Riz", "25\u00a0kg"],
  brands: ["Grain d’Or", "Marque du Marché"],
  several: dayComparison(dayPrices),
  one: dayComparison(dayPrices.slice(1, 2)),
  none: dayComparison([]),
};

/** B31 with the shop's prices of the day (Stage 3, slice 4b): Maison Awa's rice, as handoff 3's F56 has it,
 * and the five prices it confirmed that morning. */
const awaPrice = (entry: typeof dayRice, amount: number) => ({
  entry,
  price: {
    id: `prq_${entry.id}`,
    amount,
    confirmedAt: "2026-12-02T08:40:00.000Z",
    expiresAt: "2026-12-03T08:40:00.000Z",
  },
});
const awaRice = awaPrice(dayRice, 14_500);
export const labShopPrices = {
  one: { ...labShop.shop, products: [awaRice], productCount: 1 },
  several: {
    ...labShop.shop,
    // The last has no price of the day: « Demander le prix ».
    products: [
      awaRice,
      awaPrice(dayEntry(oil5.id, oil5.title), 5_700),
      awaPrice(dayEntry(broken25.id, broken25.title), 16_500),
      { entry: dayEntry(broken50.id, broken50.title), price: null },
      awaPrice(dayEntry("var_farine", "Farine de blé"), 9_000),
    ],
    productCount: 5,
  },
};

/** Le Prix du Jour's price requests (Stage 3, slice 5), as handoff 6's F04 to F08 draw them: Debby asks for
 * the rice on 3 December at 10 h, and Maison Awa answers her alone at 10:30. */
const askedZones = [gounghin, pissy].map(({ id, name }) => ({ id, name }));
const askedRice = {
  id: "inq_riz",
  entry: dayRice,
  state: "open" as const,
  expiresAt: "2026-12-04T10:00:00.000Z",
  answered: false,
  zones: askedZones,
  shops: 0,
  shopsUntil: null,
};
const awaAnswer = {
  id: "ans_awa",
  version: 1,
  shop: { publicId: "sto_awa", name: "Maison Awa", zone: gounghin.name },
  amount: 13_800,
  answeredAt: "2026-12-03T10:30:00.000Z",
  expiresAt: "2026-12-04T10:30:00.000Z",
  reservable: true,
};
const askedNow = "2026-12-03T10:35:00.000Z";
const askedDetail = { ...askedRice, answers: [], lowest: null, serverTime: askedNow };
export const labAsk = {
  now: "2026-12-03T10:00:00.000Z",
  zones: askedZones,
  /** Added to the comparison after the request was sent (D7). */
  added: { id: patteDoie.id, name: patteDoie.name },
  asked: askedRice,
  answered: { ...askedDetail, answered: true, answers: [awaAnswer] },
  /** The same answer, and what Boutique A published since for everyone. */
  published: {
    ...askedDetail,
    answered: true,
    answers: [awaAnswer],
    shops: 1,
    shopsUntil: "2026-12-04T10:32:00.000Z",
    lowest: {
      ...dayPrice("a", "Boutique A", pissy, 14_200),
      confirmedAt: "2026-12-03T10:32:00.000Z",
      expiresAt: "2026-12-04T10:32:00.000Z",
    },
  },
  waiting: askedDetail,
  none: { ...askedDetail, state: "expired" as const, expiresAt: "2026-12-03T10:00:00.000Z" },
  list: {
    items: [
      { ...askedRice, answered: true, answers: 1, answersUntil: awaAnswer.expiresAt },
      {
        ...askedRice,
        id: "inq_brise",
        entry: dayEntry("var_riz_grain_dor", "Riz brisé · Grain d’Or · sac de 25\u00a0kg"),
        answers: 0,
        answersUntil: null,
      },
      {
        ...askedRice,
        id: "inq_farine",
        entry: dayEntry("var_farine_50kg", "Farine de blé · Marque du Marché · sac de 50\u00a0kg"),
        state: "expired" as const,
        expiresAt: "2026-12-03T09:00:00.000Z",
        answers: 0,
        answersUntil: null,
      },
    ],
    serverTime: askedNow,
  },
};

/** « Mes alertes » (Stage 3, slice 8), as handoff 6's F09 and F10 draw them: on 2 December at 10 h Debby wants
 * the rice at 13 500 F CFA; on the 4th at 09:30 Boutique A has it at that price, and the oil is still watched. */
const alertEnd = "2027-01-01T10:00:00.000Z";
const riceAlert = {
  id: "alr_riz",
  version: 1,
  entry: dayRice,
  target: 13_500,
  zones: askedZones,
  state: "active" as const,
  expiresAt: alertEnd,
  reached: null,
};
const oilAlert = { ...riceAlert, id: "alr_huile", entry: dayEntry(oil5.id, oil5.title), target: 5_000 };
export const labAlerts = {
  now: "2026-12-02T10:00:00.000Z",
  later: "2026-12-04T09:30:00.000Z",
  zones: [gounghin.name, pissy.name],
  otherZones: [pissy.name, patteDoie.name],
  rice: riceAlert,
  lowest: wendPrice,
  reached: [
    {
      ...riceAlert,
      reached: {
        ...dayPrice("a", "Boutique A", gounghin, 13_500),
        confirmedAt: "2026-12-04T09:00:00.000Z",
        expiresAt: "2026-12-05T09:00:00.000Z",
      },
    },
    oilAlert,
  ],
  /** In pause, over, and on a pack Le Prix du Jour follows no more. */
  still: [
    { ...riceAlert, state: "paused" as const },
    { ...oilAlert, state: "expired" as const, expiresAt: "2026-12-03T10:00:00.000Z" },
    {
      ...riceAlert,
      id: "alr_farine",
      entry: dayEntry("var_farine_50kg", "Farine de blé · Marque du Marché · sac de 50\u00a0kg"),
      target: 24_000,
      state: "not_followed" as const,
    },
  ],
  limit: 10,
};

/** Favoris and « Mes économies » (Stage 3, slice 9), as handoff 6's F11 and F12 draw them, their references told
 * with their zone and hour (D11): read on 4 December at 9 h 30. */
const savedAt = "2026-12-04T09:30:00.000Z";
const flour = dayEntry("var_farine_50kg", "Farine de blé · Marque du Marché · sac de 50\u00a0kg");
const ricePack = {
  type: "pack" as const,
  id: dayRice.id,
  keptAs: "fav_riz",
  followed: true,
  pack: {
    entry: dayRice,
    shops: 3,
    shopsUntil: "2026-12-05T08:00:00.000Z",
    lowest: { ...wendPrice, confirmedAt: "2026-12-04T08:10:00.000Z", expiresAt: "2026-12-05T08:10:00.000Z" },
  },
};
const flourPack = {
  type: "pack" as const,
  id: flour.id,
  keptAs: "fav_farine",
  followed: true,
  pack: { entry: flour, shops: 0, lowest: null },
};
export const labSaved = {
  now: savedAt,
  favourites: [ricePack, flourPack],
  /** Its price has ended, and the oil isn't followed any more. */
  ended: [
    { ...ricePack, pack: { entry: dayRice, shops: 0, lowest: null } },
    {
      ...flourPack,
      id: oil5.id,
      keptAs: "fav_huile",
      followed: false,
      pack: { ...flourPack.pack, entry: dayEntry(oil5.id, oil5.title) },
    },
  ],
  total: 500,
  savings: [
    {
      id: "pur_riz",
      entry: dayRice,
      quantity: 1,
      shop: "Maison Awa",
      zone: gounghin.name,
      paid: 13_800,
      collectedAt: "2026-12-03T14:10:00.000Z",
      givenBack: null,
      simulated: false,
      reference: {
        shop: "Alimentation Wend",
        zone: pissy.name,
        each: 14_300,
        total: 14_300,
        confirmedAt: "2026-12-03T09:20:00.000Z",
        saved: 500,
      },
    },
    {
      id: "pur_ventilateur",
      entry: dayEntry("var_ventilateur", "Ventilateur"),
      quantity: 1,
      shop: "Wend Électronique",
      zone: pissy.name,
      paid: 22_000,
      collectedAt: "2026-12-02T16:00:00.000Z",
      givenBack: null,
      simulated: false,
      reference: null,
    },
  ],
  /** Money given back since (A13), the last collected first: a part of the rice's, which saved nothing any more; and the
   * oil, as it was. */
  givenBack: [
    {
      id: "pur_riz",
      entry: dayRice,
      quantity: 1,
      shop: "Maison Awa",
      zone: gounghin.name,
      paid: 13_800,
      collectedAt: "2026-12-03T14:10:00.000Z",
      givenBack: 1_000,
      simulated: false,
      reference: {
        shop: "Alimentation Wend",
        zone: pissy.name,
        each: 14_300,
        total: 14_300,
        confirmedAt: "2026-12-03T09:20:00.000Z",
        saved: 0,
      },
    },
    {
      id: "pur_huile",
      entry: dayEntry(oil5.id, oil5.title),
      quantity: 1,
      shop: "Alimentation Wend",
      zone: pissy.name,
      paid: 6_000,
      collectedAt: "2026-12-01T16:00:00.000Z",
      givenBack: null,
      simulated: false,
      reference: {
        shop: "Maison Awa",
        zone: gounghin.name,
        each: 6_500,
        total: 6_500,
        confirmedAt: "2026-12-01T09:00:00.000Z",
        saved: 500,
      },
    },
  ],
};

/** B28 and Accueil's card (Stage 4, slice 2), as handoff 7's brief gives them: Debby's four payments on Saturday 5
 * December 2026 at 10:00, all with the simulated partner. The rice's deposit has no answer yet; the fan, paid in full,
 * closed lower, so the difference is on its way back; the polo's deposit is confirmed; too few joined for the oil, and
 * its money is late coming back. */
const paidFor = (id: string, title: string, shop: string, zone: string) => ({
  id: `pay_${id}`,
  simulated: true,
  entry: dayEntry(`var_${id}`, title),
  quantity: 1,
  shop,
  zone,
  fees: 0,
});
const ricePaid = {
  ...paidFor("riz", rice25.title, "Alimentation Wend", pissy.name),
  reference: "P7QM-4TXD",
  kind: "deposit" as const,
  state: "to_verify" as const,
  amount: 3_000,
  hasPlace: false,
  startedAt: "2026-12-05T09:50:00.000Z",
};
const fanPaid = {
  ...paidFor("ventilateur", "Ventilateur sur pied 16\u00a0pouces", "Boutique A", gounghin.name),
  reference: "B3KT-7WQE",
  kind: "full" as const,
  state: "confirmed" as const,
  amount: 15_000,
  hasPlace: true,
  startedAt: "2026-12-03T10:12:00.000Z",
};
const poloPaid = {
  ...paidFor("polo", "Polo en coton · taille\u00a0M", "Maison Awa", gounghin.name),
  reference: "H2VN-8LRS",
  kind: "deposit" as const,
  state: "confirmed" as const,
  amount: 1_000,
  hasPlace: true,
  startedAt: "2026-12-02T16:20:00.000Z",
};
const oilPaid = {
  ...paidFor("huile", oil5.title, "Boutique A", gounghin.name),
  reference: "D9CW-3ZFA",
  kind: "full" as const,
  state: "confirmed" as const,
  amount: 6_000,
  hasPlace: true,
  startedAt: "2026-12-01T11:05:00.000Z",
};
const paidAt = "2026-12-05T10:00:00.000Z";
const aboutShop = ["not_supplied", "asked_more", "defective", "different", "other"] as const;
const paidPage = {
  network: "Réseau A",
  taken: null,
  finalPrice: null,
  balance: null,
  refunds: [],
  problems: [...aboutShop],
  caseId: null,
  canCheck: false,
  planId: null,
  payUrl: null,
  serverTime: paidAt,
};
const fanBack = {
  id: "ref_ventilateur",
  amount: 5_000,
  reason: "price_difference" as const,
  state: "in_progress" as const,
  late: false,
  waits: false,
  confirmedAt: null,
};
const fanPage = {
  ...paidPage,
  ...fanPaid,
  taken: 15_000,
  finalPrice: 10_000,
  balance: 0,
  refunds: [fanBack],
  problems: ["refund_missing" as const, ...aboutShop],
};
const poloPage = { ...paidPage, ...poloPaid, taken: 1_000, finalPrice: 2_500, balance: 1_500 };
const ricePage = {
  ...paidPage,
  ...ricePaid,
  problems: ["not_confirmed" as const, "other" as const],
  canCheck: true,
};
const riceTaken = { ...ricePage, state: "confirmed" as const, taken: 3_000, canCheck: false };
const fanGiven = { ...fanBack, state: "confirmed" as const, confirmedAt: "2026-12-05T14:30:00.000Z" };
const afternoon = "2026-12-05T14:31:00.000Z";
export const labPayments = {
  now: paidAt,
  items: [
    { ...ricePaid, refund: null },
    { ...fanPaid, refund: { state: "in_progress" as const, amount: 5_000 } },
    { ...poloPaid, refund: null },
    { ...oilPaid, refund: { state: "to_verify" as const, amount: 6_000 } },
  ],
  kept: { id: ricePaid.id, reference: ricePaid.reference, simulated: true },
  checking: ricePage,
  failed: { ...ricePage, state: "failed" as const, canCheck: false },
  /** Just started: the partner's page has something to do (B18). */
  toPay: { ...ricePage, payUrl: "https://exemple.invalid/paiement" },
  deposit: poloPage,
  /** Two of them: every sum is for both. */
  two: { ...poloPage, quantity: 2, amount: 2_000, taken: 2_000, finalPrice: 5_000, balance: 3_000 },
  /** Before the final price is known. */
  full: { ...paidPage, ...fanPaid, taken: 15_000 },
  /** Taken too late to have a place: all of it goes back. */
  noPlace: {
    ...riceTaken,
    refunds: [{ ...fanBack, id: "ref_riz", amount: 3_000, reason: "no_place" as const, state: "due" as const }],
    problems: ["refund_missing" as const, "other" as const],
  },
  /** The final price is known; the difference isn't sent yet. */
  due: { ...fanPage, refunds: [{ ...fanBack, state: "due" as const }] },
  partial: fanPage,
  returned: { ...fanPage, refunds: [fanGiven], serverTime: afternoon },
  late: {
    ...paidPage,
    ...oilPaid,
    taken: 6_000,
    refunds: [
      {
        ...fanBack,
        id: "ref_huile",
        amount: 6_000,
        reason: "minimum_not_met" as const,
        state: "to_verify" as const,
        late: true,
      },
    ],
    problems: [],
    caseId: "cas_huile",
  },
  reversed: { ...poloPage, state: "reversed" as const, balance: null, hasPlace: false },
  /** Decided for the buyer after the shop was paid: a second refund, that waits for the shop's money. */
  waits: {
    ...fanPage,
    balance: null,
    refunds: [
      fanGiven,
      {
        ...fanBack,
        id: "ref_ventilateur_2",
        amount: 10_000,
        reason: "dispute" as const,
        state: "due" as const,
        waits: true,
      },
    ],
    problems: [],
    caseId: "cas_ventilateur",
    serverTime: "2026-12-10T11:30:00.000Z",
  },
  /** Decided for the buyer before the shop was paid: the difference and the rest are both back. */
  bothBack: {
    ...fanPage,
    balance: null,
    refunds: [
      fanGiven,
      {
        ...fanGiven,
        id: "ref_ventilateur_2",
        amount: 10_000,
        reason: "dispute" as const,
        confirmedAt: "2026-12-06T09:10:00.000Z",
      },
    ],
    problems: ["other" as const],
    serverTime: "2026-12-06T11:30:00.000Z",
  },
  /** Its case is about the refund: a problem with the shop may still be reported (FQ130). */
  another: {
    ...fanPage,
    problems: ["not_supplied" as const, "asked_more" as const, "defective" as const, "different" as const],
    caseId: "cas_ventilateur_2",
  },
  /** The partner took another sum than asked, fees included. */
  otherSum: { ...ricePage, fees: 100, taken: 2_500 },
};

/** B30 about a payment (Stage 4, slice 3), as the contract's two cases have it: Debby reports the oil's late refund;
 * and, the fan handed over broken, Mon Bro decided for her after the shop was paid. No frame draws them. */
const debbyCase = {
  ...benCase,
  kind: "payment_problem" as const,
  subject: null,
  onHold: false,
};
const oilWords = "Je n’ai toujours pas reçu mes 6\u202f000\u00a0F.";
const oilCase = {
  ...debbyCase,
  id: "cas_huile",
  reference: "C7JY-4RTP",
  payment: {
    id: oilPaid.id,
    reference: oilPaid.reference,
    problem: "refund_missing" as const,
    title: oilPaid.entry.title,
    branch: { name: oilPaid.shop, zone: oilPaid.zone },
    simulated: true,
    givenBack: false,
    waits: false,
  },
  statement: oilWords,
  history: [{ kind: "opened" as const, at: "2026-12-05T09:20:00.000Z", text: oilWords, photos: 0 }],
  openedAt: "2026-12-05T09:20:00.000Z",
  serverTime: paidAt,
};
const fanWords = "La grille du ventilateur est cassée.";
const fanDecision = "L’article a été remis avec une grille cassée : tu es remboursé de ce que tu as payé en ligne.";
const fanCase = {
  ...debbyCase,
  id: "cas_ventilateur",
  reference: "R2WM-8QXF",
  state: "resolved" as const,
  payment: {
    ...oilCase.payment,
    id: fanPaid.id,
    reference: fanPaid.reference,
    problem: "defective" as const,
    title: fanPaid.entry.title,
    givenBack: true,
    waits: true,
  },
  statement: fanWords,
  history: [
    { kind: "opened" as const, at: "2026-12-07T09:00:00.000Z", text: fanWords, photos: 0 },
    { kind: "taken" as const, at: "2026-12-07T09:30:00.000Z", text: null, photos: 0 },
    { kind: "resolved" as const, at: "2026-12-10T11:00:00.000Z", text: fanDecision, photos: 0 },
  ],
  resolution: {
    outcome: "closed" as const,
    message: fanDecision,
    decidedAt: "2026-12-10T11:00:00.000Z",
    newDeadline: null,
    money: { paidOnline: 15_000, paidAtCounter: 0, refundDue: 10_000 },
  },
  openedAt: "2026-12-07T09:00:00.000Z",
  serverTime: "2026-12-10T11:30:00.000Z",
};
export const labPaymentCases = {
  words: "Le remboursement du ventilateur n’est pas arrivé.",
  open: oilCase,
  decided: fanCase,
  list: [oilCase, fanCase],
};

/** B22 at a price of the day (Stage 3, slice 7): Ben reserves Maison Awa's rice on 2 December at 09:10, to
 * collect at Gounghin before the next day at the same hour. No frame draws it: F37's page, with B06's
 * quantity. */
export const labDayReserve = {
  now: pricesAt,
  price: {
    source: { type: "daily_price" as const, id: "awa", version: 1, acceptedZoneId: null },
    entry: dayRice,
    shop: `Maison Awa · ${gounghin.name}`,
    amount: 14_500,
    storefrontId: "sto_awa",
    outside: null,
  },
  /** The same, for a buyer who has added Gounghin to this comparison alone. */
  away: { outside: gounghin },
  preview: {
    branch: { id: "bra_awa_gounghin", name: "Maison Awa", zone: gounghin.name },
    product: { variant: dayRice, condition: "new" as const, alternative: false },
    quantity: 1,
    total: 14_500,
    amountDue: 14_500,
    deadline: "2026-12-03T09:10:00.000Z",
    pickup: { ...wendPickup, address: "Gounghin · avenue du marché · Ouagadougou", landmark: "avenue du marché" },
    serverTime: pricesAt,
  },
  /** What the buyer saw before Maison Awa changed it. */
  seen: 14_000,
};

/** M09 · Prix demandés (Stage 3, slice 6), as handoff 6's F16 to F19 draw it: Maison Awa · Gounghin on 3
 * December, two buyers asking for its rice, the first at 10 h; read at 10:28, the first answered at 10:30. */
const wholeDay = (from: string) => new Date(Date.parse(from) + 24 * 60 * 60 * 1000).toISOString();
const askerAt = (id: string, askedAt: string) => ({ id, askedAt, expiresAt: wholeDay(askedAt) });
const first = askerAt("inq_1", "2026-12-03T10:00:00.000Z");
const second = askerAt("inq_2", "2026-12-03T10:12:00.000Z");
const given = (id: string, amount: number, from: string) => ({
  id: `ans_${id}`,
  version: 1,
  held: true,
  amount,
  expiresAt: wholeDay(from),
});
const firstAnswered = { ...first, answer: given("inq_1", 13_800, "2026-12-03T10:30:00.000Z") };
const askedRow = {
  variant: rice25,
  askers: [first, second],
  count: 2,
  moreWaiting: 0,
  /** What the shop last said for everyone, past its 24 hours since 09:05. */
  price: {
    variant: rice25,
    version: 2,
    last: inStock(14_500, "2026-12-03T09:05:00.000Z"),
    reason: "expired" as const,
  },
};
export const labAsked = {
  now: "2026-12-03T10:28:00.000Z",
  sentAt: "2026-12-03T10:30:00.000Z",
  two: askedRow,
  one: { ...askedRow, askers: [first], count: 1 },
  sent: { ...askedRow, askers: [second, firstAnswered] },
  /** The first one's answer taken back: they wait again, and so does the second. */
  takenBack: {
    ...askedRow,
    askers: [{ ...firstAnswered, answer: { ...firstAnswered.answer, version: 2, held: false } }, second],
  },
  /** Both answered, and the shop's price published for everyone at 10:35. */
  answered: {
    ...askedRow,
    askers: [firstAnswered, { ...second, answer: given("inq_2", 14_000, "2026-12-03T10:33:00.000Z") }],
    price: { variant: rice25, version: 3, last: inStock(14_500, "2026-12-04T10:35:00.000Z") },
  },
  /** A second row, its only buyer answered. */
  oil: {
    ...askedRow,
    variant: oil5,
    askers: [firstAnswered],
    count: 1,
    price: { variant: oil5, version: 0, reason: "never_priced" as const },
  },
};

/** Stage 4, slice 4 (M18): the money of Boutique A · Gounghin on Tuesday 8 December 2026 at 10:00, as handoff 7's F08
 * and F09 draw it: the simulated partner's (T44). */
const shopSums = {
  simulated: true,
  atPartner: 180_000,
  ready: 40_000,
  onItsWay: 0,
  waiting: 120_000,
  blocked: 20_000,
  wide: [],
  paidOut: 165_000,
  undecided: 9_000,
  toGiveBack: 6_000,
  toReturn: 0,
  debts: [],
};
const shopPayouts = [
  { id: "pyo_1207", amount: 120_000, paidAt: "2026-12-07T08:00:00.000Z" },
  { id: "pyo_1124", amount: 45_000, paidAt: "2026-11-24T09:04:00.000Z" },
];
const moneyReadAt = "2026-12-08T10:00:00.000Z";
const firstFan = {
  id: "ord_ventilateur_1",
  reference: "V5KD-8HWN",
  title: "Ventilateur sur pied 16\u00A0pouces",
  quantity: 1,
  amount: 10_000,
  collectedAt: "2026-12-05T11:00:00.000Z",
  caseId: null as string | null,
};
const secondFan = {
  ...firstFan,
  id: "ord_ventilateur_2",
  reference: "H6WN-2PQD",
  collectedAt: "2026-12-05T15:20:00.000Z",
};
const heldSums = { ...shopSums, ready: 0, onItsWay: 25_000, blocked: 35_000 };
const noSums = { ...shopSums, atPartner: 0, ready: 0, waiting: 0, blocked: 0, paidOut: 0, undecided: 0, toGiveBack: 0 };
export const labMoney = {
  shop: { business: "Boutique A", branch: "Gounghin" },
  now: moneyReadAt,
  drawn: { sums: shopSums, payouts: shopPayouts, serverTime: moneyReadAt },
  /** The payout account changed: no sale is paid out until the partner has checked it. */
  held: {
    sums: { ...heldSums, wide: ["account_not_verified" as const] },
    payouts: shopPayouts,
    serverTime: moneyReadAt,
  },
  /** A dispute decided for the buyer once the shop had been paid (FQ128). */
  owes: {
    sums: { ...shopSums, toReturn: 10_000, debts: [{ reference: "R6YB-2KVN", sale: "V5KD-8HWN", left: 10_000 }] },
    payouts: shopPayouts,
    serverTime: moneyReadAt,
  },
  /** Two of them, a part of the first already back. */
  owesTwo: {
    sums: {
      ...shopSums,
      toReturn: 18_500,
      debts: [
        { reference: "R6YB-2KVN", sale: "V5KD-8HWN", left: 6_000 },
        { reference: "K8PM-4TCX", sale: "H6WN-2PQD", left: 12_500 },
      ],
    },
    payouts: shopPayouts,
    serverTime: moneyReadAt,
  },
  none: { sums: noSums, payouts: [], serverTime: moneyReadAt },
  /** A payout a day, and a total of seven figures. */
  many: {
    sums: { ...shopSums, atPartner: 1_250_000, ready: 1_110_000, paidOut: 12_480_000 },
    payouts: Array.from({ length: 24 }, (_, day) => ({
      id: `pyo_many_${String(day)}`,
      amount: 520_000,
      paidAt: new Date(Date.parse(moneyReadAt) - day * 86_400_000).toISOString(),
    })),
    serverTime: moneyReadAt,
  },
  blocked: {
    sums: shopSums,
    sales: [
      { ...firstFan, reasons: ["dispute" as const], caseId: "cas_shop_ventilateur" },
      { ...secondFan, reasons: ["partner_difference" as const] },
    ],
    serverTime: moneyReadAt,
  },
  /** Two pieces in one sale of a plan (ADR-098). */
  blockedSeveral: {
    sums: shopSums,
    sales: [
      { ...firstFan, quantity: 2, amount: 20_000, reasons: ["dispute" as const], caseId: "cas_shop_ventilateur" },
    ],
    serverTime: moneyReadAt,
  },
  /** The shop restricted: said once, and a sale's own reason beside it. */
  blockedAll: {
    sums: { ...heldSums, wide: ["shop_restricted" as const] },
    sales: [
      { ...firstFan, reasons: ["shop_restricted" as const, "refund_open" as const] },
      { ...secondFan, amount: 25_000, collectedAt: null, reasons: ["shop_restricted" as const] },
    ],
    serverTime: moneyReadAt,
  },
  blockedNone: { sums: { ...shopSums, blocked: 0 }, sales: [], serverTime: moneyReadAt },
};
/** Slice 5 (M18 / Compte de versement): the account of the same shop, on the same Tuesday, as handoff 7's F10 draws it
 * and as the contract's examples change it (FQ129). */
const accountA = {
  network: "Réseau A",
  suffix: "42",
  state: "verified" as const,
  givenAt: "2026-11-20T09:00:00.000Z",
  waitsUntil: null,
};
const accountRest = {
  networks: [
    { id: "net_a", name: "Réseau A" },
    { id: "net_b", name: "Réseau B" },
  ],
  holders: ["owner" as const, "shop" as const],
  simulated: true,
  serverTime: moneyReadAt,
};
const accountB = {
  ...accountA,
  network: "Réseau B",
  suffix: "17",
  givenAt: moneyReadAt,
  waitsUntil: "2026-12-11T10:00:00.000Z",
};
export const labAccount = {
  now: moneyReadAt,
  verified: { ...accountRest, account: accountA },
  none: { ...accountRest, account: null },
  checking: { ...accountRest, account: { ...accountB, state: "checking" as const } },
  /** Checked by the partner, within the 72 hours. */
  waiting: { ...accountRest, account: accountB },
  refused: { ...accountRest, account: { ...accountB, state: "refused" as const } },
  networks: accountRest.networks,
  holders: accountRest.holders,
  /** What an owner types: a number nobody has. */
  typed: { network: "net_b", phone: "70000017", holder: "owner" as const },
  codeSuffix: "27",
};
/** Slices 6a and 6b (M19): the same shop's cases, as handoff 7's F11 and F12 draw them and as the contract's examples go on
 * (FQ128). `answeredAt` and the rest are the server's times. */
const caseHead = {
  id: "cas_shop_ventilateur",
  reference: "W4RT-6MHC",
  kind: "dispute" as const,
  state: "in_review" as const,
  simulated: true,
  problem: "defective" as const,
  sale: { reference: firstFan.reference, title: firstFan.title, quantity: 1 },
  payout: null,
  held: 10_000 as number | null,
  debt: null,
  question: {
    text: "Avez-vous vérifié l’article avec le client avant la remise\u00A0?",
    answerBy: "2026-12-09T09:00:00.000Z",
    waits: true,
  },
};
const caseAnswer = "Oui, nous l’avons branché ensemble au comptoir.";
const askedCase = {
  ...caseHead,
  history: [
    { kind: "opened" as const, at: "2026-12-07T08:30:00.000Z", text: null, photos: 0 },
    { kind: "question" as const, at: "2026-12-07T09:00:00.000Z", text: caseHead.question.text, photos: 0 },
  ],
  decision: null,
  canAdd: true,
  canAppeal: false,
  serverTime: moneyReadAt,
};
const answeredCase = {
  ...askedCase,
  question: { ...caseHead.question, waits: false },
  history: [
    ...askedCase.history,
    { kind: "answer" as const, at: "2026-12-08T10:05:00.000Z", text: caseAnswer, photos: 1 },
  ],
  serverTime: "2026-12-08T10:05:00.000Z",
};
const caseDecidedAt = "2026-12-10T11:00:00.000Z";
const caseEnds = (
  outcome: "given_back" | "supplied_as_agreed" | "loss_to_shop",
  message: string,
  notPaid: number | null = null,
) => ({
  state: "resolved" as const,
  held: null,
  history: [...answeredCase.history, { kind: "decided" as const, at: caseDecidedAt, text: message, photos: 0 }],
  decision: { outcome, message, decidedAt: caseDecidedAt, notPaid },
  canAdd: false,
  // Only a decision against the shop (FQ128).
  canAppeal: outcome !== "supplied_as_agreed",
  serverTime: "2026-12-10T12:00:00.000Z",
});
const caseDebt = { reference: "R6YB-2KVN", amount: 10_000, left: 10_000, returnedAt: null as string | null };
const agreedCase = { ...answeredCase, ...caseEnds("supplied_as_agreed", "La remise était conforme.") };
const owingCase = {
  ...answeredCase,
  ...caseEnds(
    "given_back",
    "L’article a été remis avec une grille cassée. La somme déjà versée est à rendre au prestataire.",
  ),
  id: "cas_shop_ventilateur_2",
  reference: "F3QC-7ZTM",
  sale: { reference: secondFan.reference, title: secondFan.title, quantity: 1 },
  debt: caseDebt,
  // Until that money is back.
  canAdd: true,
};
const payoutCase = {
  ...caseHead,
  id: "cas_shop_payout",
  reference: "M5GR-8XDQ",
  kind: "payout" as const,
  state: "open" as const,
  problem: null,
  sale: null,
  payout: { reference: "T7HK-3WPB", amount: 25_000 },
  held: null,
  question: null,
};
const givenBackCase = {
  ...answeredCase,
  ...caseEnds("given_back", "L’article a été remis avec une grille cassée.", 10_000),
};
/** Slice 6b: the shop contests that decision, and Mon Bro answers it (FQ128). */
const caseAppeal = "La grille était entière quand le client est parti.";
const appealedCase = {
  ...givenBackCase,
  state: "appealed" as const,
  history: [
    ...givenBackCase.history,
    { kind: "appealed" as const, at: "2026-12-10T12:00:00.000Z", text: caseAppeal, photos: 0 },
  ],
  canAdd: true,
  canAppeal: false,
};
const caseOpened = "Le client a bien payé 10 000 F CFA. Pourquoi cette vente est-elle bloquée ?";
export const labShopCases = {
  now: moneyReadAt,
  answer: caseAnswer,
  asked: askedCase,
  /** An hour past the time to answer: still possible, until it's decided. */
  late: { ...askedCase, serverTime: "2026-12-09T10:00:00.000Z" },
  answered: answeredCase,
  givenBack: givenBackCase,
  appeal: caseAppeal,
  appealed: appealedCase,
  appealAnswered: {
    ...appealedCase,
    state: "resolved" as const,
    history: [
      ...appealedCase.history,
      {
        kind: "appeal_answered" as const,
        at: "2026-12-11T09:00:00.000Z",
        text: "Nous avons relu vos réponses et la photo : la décision est maintenue.",
        photos: 0,
      },
    ],
    canAdd: false,
    serverTime: "2026-12-11T09:00:00.000Z",
  },
  /** A sale of « Bloqué », what the owner asks about it, and the case it opens. */
  sale: { title: secondFan.title, reference: secondFan.reference, simulated: true },
  words: caseOpened,
  more: "Le client peut confirmer qu’il a tout payé.",
  onRestriction: "Nous avons renvoyé le document demandé. La restriction est-elle toujours en place ?",
  opened: {
    ...askedCase,
    id: "cas_shop_sale",
    reference: "P2WL-6TKC",
    kind: "sale" as const,
    state: "open" as const,
    problem: null,
    sale: { reference: secondFan.reference, title: secondFan.title, quantity: 1 },
    held: null,
    question: null,
    history: [{ kind: "opened" as const, at: moneyReadAt, text: caseOpened, photos: 0 }],
  },
  agreed: agreedCase,
  owes: owingCase,
  /** A part of it is back at the partner. */
  owesLess: { ...owingCase, debt: { ...caseDebt, left: 6_000 } },
  returned: {
    ...owingCase,
    debt: { ...caseDebt, left: 0, returnedAt: "2026-12-11T15:00:00.000Z" },
    canAdd: false,
    serverTime: "2026-12-11T16:00:00.000Z",
  },
  /** The customer contested the decision: its money is blocked again. */
  again: {
    ...agreedCase,
    state: "in_review" as const,
    held: 10_000,
    decision: null,
    history: [
      ...agreedCase.history,
      { kind: "reopened" as const, at: "2026-12-10T15:00:00.000Z", text: null, photos: 0 },
    ],
    canAdd: true,
    serverTime: "2026-12-10T15:00:00.000Z",
  },
  /** The partner took a payment back once the polo was handed over. */
  takenBack: {
    ...caseHead,
    id: "cas_shop_polo",
    reference: "K9TX-6LWG",
    kind: "payment_taken_back" as const,
    state: "open" as const,
    problem: null,
    sale: { reference: "S3YN-5HGQ", title: "Polo homme · Taille M", quantity: 2 },
    held: null,
    question: null,
    history: [{ kind: "opened" as const, at: "2026-12-05T08:00:00.000Z", text: null, photos: 0 }],
    decision: null,
    canAdd: true,
    canAppeal: false,
    serverTime: "2026-12-05T10:00:00.000Z",
  },
  list: [
    caseHead,
    payoutCase,
    { ...owingCase, question: null },
    { ...caseHead, ...caseEnds("supplied_as_agreed", "La remise était conforme."), id: "cas_shop_3", question: null },
  ],
};

/** Plans d'offre as handoff 8 draws them (B15, B16): the fan at 17 of 30, the rice paid in full, the solar
 * kit, on Wednesday 2 December at 9 h. The fan's other states are the same plan at another moment. Their steps start at
 * the fewest buyers each needs, and their highest price is the one there (the founder, 29 December 2026). */
const planEntry = (id: string, title: string) => ({
  kind: "variant" as const,
  id,
  title,
  attributes: [],
  required: [],
});
/** Its steps, each from so many pieces; the one of the price now is marked, the first until enough have paid. */
const planTiers = (places: number, now: number | null, ...steps: [from: number, price: number][]) =>
  steps.map(([from, price], index) => ({
    from,
    to: (steps[index + 1]?.[0] ?? places + 1) - 1,
    price,
    current: price === now,
  }));
const fanTiers = (now: number | null) => planTiers(30, now, [10, 13_500], [20, 12_000], [30, 10_000]);
const teleTiers = (now: number) => planTiers(10, now, [3, 14_000], [7, 13_000], [10, 12_500]);
const teleAt = (confirmed: 5 | 8) =>
  confirmed === 5
    ? { confirmed, next: { missing: 2, price: 13_000 } }
    : {
        confirmed,
        price: 13_000,
        tiers: teleTiers(13_000),
        next: { missing: 2, price: 12_500 },
        balance: { now: 10_500, most: 11_500 },
      };
const labFan: TheirPlan = {
  id: "pl_ventilateur",
  simulated: true,
  state: "open",
  full: false,
  suspended: false,
  entry: planEntry("var_ventilateur", "Ventilateur sur pied 16 pouces"),
  condition: "new",
  warrantyMonths: 6,
  shop: { publicId: "bq_boutique_a", name: "Boutique A", zone: "Gounghin", zoneId: "zon_gounghin" },
  price: 13_500,
  maximum: 13_500,
  lowest: 10_000,
  finalPrice: null,
  upfront: { kind: "deposit", amount: 3_000, fees: 0, total: 3_000 },
  balance: { now: 10_500, most: 10_500 },
  confirmed: 17,
  places: 30,
  minimum: 10,
  maxEach: 1,
  tiers: fanTiers(13_500),
  next: { missing: 3, price: 12_000 },
  opensAt: "2026-12-01T08:00:00Z",
  closesAt: "2026-12-04T18:00:00Z",
  cancelBefore: "2026-12-04T18:00:00Z",
  resultAt: "2026-12-04T18:10:00Z",
  decidedAt: null,
  pickup: { from: "2026-12-05T08:00:00Z", until: "2026-12-11T18:00:00Z" },
  outside: false,
  place: null,
  serverTime: "2026-12-02T09:00:00Z",
};
const labPlan = (more: Partial<TheirPlan>): TheirPlan => ({ ...labFan, ...more });
/** Where the fan's shop has moved to. */
const labNewAddress = { address: "Avenue de la Liberté", landmark: "À côté de la station-service" };
const labPlace: MyPlace = {
  id: "par_ventilateur",
  quantity: 1,
  state: "paying",
  ended: null,
  paymentId: "pay_ventilateur",
  checking: true,
  settled: null,
  paid: 0,
  canLeave: true,
  back: null,
  withFees: false,
  refund: null,
  balance: null,
  pickupId: null,
};
/** One the plan's decision settled. */
const labOver = { ...labPlace, checking: false, settled: "confirmed" as const, canLeave: false };
const labRice = labPlan({
  id: "pl_riz",
  entry: planEntry("var_riz", "Riz parfumé · Marque du Marché · sac de 25\u00a0kg"),
  warrantyMonths: 0,
  shop: { publicId: "bq_wend", name: "Alimentation Wend", zone: "Pissy", zoneId: "zon_pissy" },
  price: 12_500,
  maximum: 12_500,
  lowest: 12_000,
  upfront: { kind: "full", amount: 12_500, fees: 0, total: 12_500 },
  balance: { now: 0, most: 0 },
  confirmed: 62,
  places: 75,
  minimum: 30,
  tiers: planTiers(75, 12_500, [30, 12_500], [75, 12_000]),
  next: { missing: 13, price: 12_000 },
  closesAt: "2026-12-05T18:00:00Z",
  resultAt: "2026-12-05T18:10:00Z",
  cancelBefore: "2026-12-05T18:00:00Z",
  pickup: { from: "2026-12-07T08:00:00Z", until: "2026-12-12T18:00:00Z" },
});
const labSolar = labPlan({
  id: "pl_solaire",
  entry: planEntry("var_solaire", "Kit solaire · 100\u00a0W"),
  warrantyMonths: 12,
  shop: { publicId: "bq_issa", name: "Comptoir Issa", zone: "Patte d’Oie", zoneId: "zon_patte_doie" },
  price: 75_000,
  maximum: 75_000,
  lowest: 70_000,
  upfront: { kind: "deposit", amount: 15_000, fees: 0, total: 15_000 },
  balance: { now: 60_000, most: 60_000 },
  confirmed: 18,
  places: 25,
  minimum: 15,
  tiers: planTiers(25, 75_000, [15, 75_000], [25, 70_000]),
  next: { missing: 7, price: 70_000 },
  closesAt: "2026-12-08T18:00:00Z",
  resultAt: "2026-12-08T18:10:00Z",
  cancelBefore: "2026-12-07T18:00:00Z",
  pickup: { from: "2026-12-09T08:00:00Z", until: "2026-12-15T18:00:00Z" },
});
/** The founder's own example (29 December 2026): a television, three buyers at least, on Tuesday 29 December. */
const labTele = labPlan({
  id: "pl_tele",
  entry: planEntry("var_tele", "Smart TV 43 pouces"),
  shop: { publicId: "bq_debby", name: "Debby Shop", zone: "Gounghin", zoneId: "zon_gounghin" },
  price: 14_000,
  maximum: 14_000,
  lowest: 12_500,
  upfront: { kind: "deposit", amount: 2_500, fees: 0, total: 2_500 },
  balance: { now: 11_500, most: 11_500 },
  confirmed: 0,
  places: 10,
  minimum: 3,
  tiers: teleTiers(14_000),
  next: { missing: 7, price: 13_000 },
  opensAt: "2026-12-29T08:00:00Z",
  closesAt: "2027-01-01T20:00:00Z",
  cancelBefore: "2027-01-01T20:00:00Z",
  resultAt: "2027-01-01T20:10:00Z",
  pickup: { from: "2027-01-02T08:00:00Z", until: "2027-01-05T18:00:00Z" },
  serverTime: "2026-12-29T09:00:00Z",
});
const teleLeft = (state: "due" | "in_progress" | "confirmed"): TheirPlan => ({
  ...labTele,
  place: {
    ...labPlace,
    id: "par_tele",
    paymentId: "pay_tele",
    state: "ended",
    ended: "buyer_cancelled",
    checking: false,
    settled: "confirmed",
    paid: 2_500,
    canLeave: false,
    refund: { state, amount: 2_500 },
  },
});
/** The fan's quote as handoff 8's F05 draws it (B17), the rice's, and the fan's with the partner's fees, before and after they moved. */
const labQuote: PlaceQuote = {
  id: "cqt_ventilateur",
  terms: "5f2b8c0d9e7a4136b1c4d8e2f7a90b3c6d5e8f1a2b4c7d9e0f3a6b8c1d4e7f20",
  simulated: true,
  shop: { name: "Boutique A", zone: "Gounghin" },
  quantity: 1,
  kind: "deposit",
  due: 3_000,
  fees: 0,
  total: 3_000,
  maximum: 13_500,
  balance: { now: 10_500, most: 10_500 },
  networks: [
    { id: "net_a", name: "Réseau A" },
    { id: "net_b", name: "Réseau B" },
  ],
  address: "Rue du marché",
  landmark: "En face de la pharmacie",
  moved: false,
  pickup: labFan.pickup,
  outside: false,
  cancelBefore: labFan.cancelBefore,
  expiresAt: "2026-12-02T09:10:00Z",
  serverTime: labFan.serverTime,
};
export const labQuotes = {
  fan: labQuote,
  /** Its shop has moved, and has confirmed that new buyers collect there (FQ176). */
  fanMoved: { ...labQuote, ...labNewAddress, moved: true },
  rice: {
    ...labQuote,
    id: "cqt_riz",
    shop: { name: "Alimentation Wend", zone: "Pissy" },
    kind: "full" as const,
    due: 12_500,
    total: 12_500,
    maximum: 12_500,
    balance: { now: 0, most: 0 },
    networks: labQuote.networks.slice(0, 1),
    pickup: labRice.pickup,
    outside: true,
    cancelBefore: labRice.cancelBefore,
  },
  fees: { ...labQuote, id: "cqt_frais", fees: 100, total: 3_100 },
  feesMoved: { ...labQuote, id: "cqt_frais_2", fees: 150, total: 3_150 },
  tele: {
    ...labQuote,
    id: "cqt_tele",
    shop: { name: "Debby Shop", zone: "Gounghin" },
    due: 2_500,
    total: 2_500,
    maximum: 14_000,
    balance: { now: 11_500, most: 11_500 },
    pickup: labTele.pickup,
    cancelBefore: labTele.cancelBefore,
    serverTime: labTele.serverTime,
  },
  /** Two of the television, in the plan that lets each buyer take three. */
  teleTwo: {
    ...labQuote,
    id: "cqt_tele_2",
    shop: { name: "Debby Shop", zone: "Gounghin" },
    quantity: 2,
    due: 5_000,
    total: 5_000,
    maximum: 28_000,
    balance: { now: 23_000, most: 23_000 },
    pickup: labTele.pickup,
    cancelBefore: labTele.cancelBefore,
    serverTime: labTele.serverTime,
  },
};
/** The same plan as shops write them since 30 December 2026: up to three pieces each, and no minimum. */
const labSeveral: TheirPlan = {
  ...labTele,
  id: "pl_tele_plusieurs",
  minimum: 1,
  maxEach: 3,
  confirmed: 5,
  tiers: planTiers(10, 14_000, [1, 14_000], [7, 13_000], [10, 12_500]),
  next: { missing: 2, price: 13_000 },
};
const labTwo: MyPlace = {
  ...labPlace,
  id: "par_tele_2",
  quantity: 2,
  paymentId: "pay_tele_2",
  state: "confirmed",
  checking: false,
  settled: "confirmed",
  paid: 5_000,
  back: 5_000,
};
/** Four minutes after the fan's end; its result comes two minutes later. */
const planOver = "2026-12-04T18:04:00Z";
const planDecided = {
  price: null,
  balance: null,
  next: null,
  decidedAt: "2026-12-04T18:06:00Z",
  serverTime: "2026-12-04T18:12:00Z",
};
export const labPlans = {
  now: labFan.serverTime,
  after: planOver,
  decided: planDecided.serverTime,
  items: [labFan, labRice, labSolar],
  fan: labFan,
  rice: labRice,
  /** The founder's own example (29 December 2026): nobody yet, then enough for it to succeed. */
  tele: labTele,
  teleReached: { ...labTele, ...teleAt(5) },
  teleLower: { ...labTele, ...teleAt(8) },
  /** Every place paid for: its best price, and nobody new while it stays so. */
  teleBest: {
    ...labTele,
    confirmed: 10,
    full: true,
    price: 12_500,
    tiers: teleTiers(12_500),
    next: null,
    balance: { now: 10_000, most: 11_500 },
  },
  /** Up to three each, and no minimum: five reserved, none yet, its end with none, a buyer of two, and what theirs came
   * to. */
  several: labSeveral,
  severalNone: {
    ...labSeveral,
    confirmed: 0,
    next: { missing: 7, price: 13_000 },
  },
  nobody: {
    ...labSeveral,
    ...planDecided,
    state: "unsuccessful" as const,
    confirmed: 0,
    tiers: labSeveral.tiers.map((one) => ({ ...one, current: false })),
    decidedAt: "2027-01-01T20:06:00Z",
    serverTime: "2027-01-01T20:12:00Z",
  },
  two: { ...labSeveral, place: labTwo },
  twoWon: {
    ...labSeveral,
    ...planDecided,
    state: "successful" as const,
    confirmed: 10,
    finalPrice: 12_500,
    tiers: planTiers(10, 12_500, [1, 14_000], [7, 13_000], [10, 12_500]),
    decidedAt: "2027-01-01T20:06:00Z",
    serverTime: "2027-01-01T20:12:00Z",
    place: { ...labTwo, state: "counted" as const, canLeave: false, back: null, balance: 20_000, pickupId: "res_tele" },
  },
  below: labPlan({ confirmed: 4, next: { missing: 16, price: 12_000 } }),
  full: labPlan({
    full: true,
    price: 12_000,
    tiers: fanTiers(12_000),
    confirmed: 28,
    next: { missing: 2, price: 10_000 },
    balance: { now: 9_000, most: 10_500 },
  }),
  suspended: labPlan({ suspended: true }),
  scheduled: labPlan({
    state: "scheduled",
    confirmed: 0,
    next: { missing: 20, price: 12_000 },
    opensAt: "2026-12-03T08:00:00Z",
  }),
  /** With the partner's fees, which nobody pays in the pilot (T38). */
  fees: labPlan({ upfront: { kind: "deposit", amount: 3_000, fees: 100, total: 3_100 } }),
  verifying: labPlan({ state: "verifying", next: null, serverTime: planOver }),
  /** The buyer's own place (B18, B20): being paid, confirmed one payment later, all of it paid, and refused. */
  paying: labPlan({ place: labPlace }),
  joined: labPlan({
    place: { ...labPlace, state: "confirmed", checking: false, settled: "confirmed", paid: 3_000, back: 3_000 },
    confirmed: 18,
    next: { missing: 2, price: 12_000 },
  }),
  /** Its shop has moved since (FQ176). */
  movedTo: labPlan({
    place: { ...labPlace, state: "confirmed", checking: false, settled: "confirmed", paid: 3_000, back: 3_000 },
    confirmed: 18,
    next: { missing: 2, price: 12_000 },
    moved: { to: labNewAddress, from: "Rue du marché" },
  }),
  paidUp: {
    ...labRice,
    place: {
      ...labPlace,
      state: "confirmed" as const,
      checking: false,
      settled: "confirmed" as const,
      paid: 12_500,
      back: 12_500,
    },
  },
  notPaid: labPlan({
    place: {
      ...labPlace,
      state: "ended",
      ended: "payment_failed",
      checking: false,
      settled: "failed",
      canLeave: false,
    },
  }),
  /** « Annuler ma participation » (B20): she left, and her 2 500 are to come back, on their way, then back. */
  left: teleLeft("due"),
  leftInProgress: teleLeft("in_progress"),
  leftBack: teleLeft("confirmed"),
  successful: labPlan({
    ...planDecided,
    state: "successful",
    confirmed: 30,
    finalPrice: 10_000,
    tiers: fanTiers(10_000),
  }),
  unsuccessful: labPlan({ ...planDecided, state: "unsuccessful", confirmed: 7, tiers: fanTiers(null) }),
  /** What it came to for a buyer who was in it (B21), as handoff 8's F08 to F10 draw it: the fan at 10 000, the rice paid
   * in full and 500 of it on its way back, the mixer short of three buyers. */
  won: labPlan({
    ...planDecided,
    state: "successful",
    confirmed: 30,
    finalPrice: 10_000,
    tiers: fanTiers(10_000),
    place: { ...labOver, state: "counted", paid: 3_000, balance: 7_000, pickupId: "res_ventilateur" },
  }),
  wonPaidUp: {
    ...labRice,
    ...planDecided,
    decidedAt: "2026-12-05T18:04:00Z",
    serverTime: "2026-12-05T18:12:00Z",
    state: "successful" as const,
    confirmed: 75,
    finalPrice: 12_000,
    tiers: planTiers(75, 12_000, [30, 12_500], [75, 12_000]),
    place: {
      ...labOver,
      state: "counted" as const,
      paid: 12_500,
      balance: 0,
      pickupId: "res_riz",
      refund: { state: "in_progress" as const, amount: 500 },
    },
  },
  lost: labPlan({
    ...planDecided,
    id: "pl_mixeur",
    entry: planEntry("var_mixeur", "Mixeur 1,5\u00a0L · 400\u00a0W"),
    shop: { publicId: "bq_issa", name: "Comptoir Issa", zone: "Patte d’Oie", zoneId: "zon_patte_doie" },
    state: "unsuccessful",
    confirmed: 7,
    upfront: { kind: "deposit", amount: 2_000, fees: 0, total: 2_000 },
    tiers: fanTiers(null),
    place: {
      ...labOver,
      state: "ended",
      ended: "minimum_not_met",
      paid: 2_000,
      refund: { state: "in_progress", amount: 2_000 },
    },
  }),
  cancelled: labPlan({
    ...planDecided,
    state: "cancelled",
    tiers: fanTiers(null),
    decidedAt: null,
    serverTime: labFan.serverTime,
  }),
  stopped: labPlan({
    ...planDecided,
    state: "cancelled",
    tiers: fanTiers(null),
    decidedAt: null,
    serverTime: labFan.serverTime,
    place: {
      ...labOver,
      state: "ended",
      ended: "plan_cancelled",
      paid: 3_000,
      refund: { state: "due", amount: 3_000 },
    },
  }),
};

/** Maison Awa's page with its own Plans d'offre (B31; Stage 6, slice 11): two that take people, one that's full. */
const ofAwa = { publicId: "bq_awa_gounghin", name: "Maison Awa", zone: gounghin.name, zoneId: gounghin.id };
export const labShopWithPlans = {
  ...labShop.shop,
  plans: [
    { ...labPlans.fan, shop: ofAwa },
    { ...labPlans.rice, shop: ofAwa },
    { ...labPlans.full, id: "cmp_lampe", entry: labSolar.entry, shop: ofAwa },
  ],
  serverTime: labPlans.now,
};

/** « Ma réservation » for what a plan sold (B23; Stage 6, slice 6), as handoff 8's F11 draws it: the fan at 10 000 F CFA,
 * 3 000 of it paid, to collect until 11 December at 18 h. Then all of it paid; its last day passed with nobody come;
 * and one the shop couldn't supply. In the shapes src/api/reservations.ts keeps. */
const labFanBranch = { id: labFan.shop.publicId, name: labFan.shop.name, zone: labFan.shop.zone };
const labFanSold = {
  id: "res_ventilateur",
  reference: "F7QM-4TXD",
  state: "reserved" as const,
  branch: labFanBranch,
  product: { variant: labFan.entry, condition: "new" as const, alternative: false },
  quantity: 1,
  total: 10_000,
  amountDue: 7_000,
  deadline: labFan.pickup.until,
  onHold: false,
  version: 1,
  offer: null,
  unitPrice: 10_000,
  fees: [],
  pickup: { ...wendPickup, address: "Gounghin · rue du marché · Ouagadougou" },
  standing: "active" as const,
  threadId: null,
  storefrontId: labFan.shop.publicId,
  purchaseId: "pur_ventilateur",
  plan: {
    paymentId: "pay_ventilateur",
    finalPrice: 10_000,
    paidOnline: 3_000,
    simulated: true,
    late: false,
    ended: null,
  },
  serverTime: "2026-12-05T09:00:00.000Z",
};
const labFanListed = {
  id: labFanSold.id,
  reference: labFanSold.reference,
  state: labFanSold.state,
  branch: labFanBranch,
  title: labFan.entry.title,
  photo: listPhoto(labFan.entry),
  condition: "new" as const,
  quantity: 1,
  amountDue: labFanSold.amountDue,
  deadline: labFanSold.deadline,
  onHold: false,
  plan: { late: false, simulated: true },
};
/** Its receipt (B24; slice 10): 3 000 of its 10 000 F CFA paid online, the rest at the counter; or all of it online, with
 * nothing to pay there and so no receipt number of the shop. */
const labFanReceipt: MyPurchase = {
  id: labFanSold.purchaseId,
  reference: labFanSold.reference,
  state: "collected",
  onHold: false,
  reservationId: labFanSold.id,
  paymentId: labFanSold.plan.paymentId,
  receipt: {
    product: { variant: labFan.entry, condition: "new" },
    quantity: 1,
    branch: { name: labFanBranch.name, zone: labFanBranch.zone },
    warrantyMonths: labFan.warrantyMonths,
    fees: [],
    total: 10_000,
    paidAtCounter: 7_000,
    paidOnline: 3_000,
    outstanding: 0,
    counterReference: "B-0417",
    handedOverAt: "2026-12-06T10:00:00.000Z",
  },
  review: null,
  reviewable: true,
  serverTime: "2026-12-06T10:05:00.000Z",
};
export const labPlanReceipt = {
  readAt: labFanReceipt.serverTime,
  deposit: labFanReceipt,
  paidOnline: {
    ...labFanReceipt,
    receipt: labFanReceipt.receipt && {
      ...labFanReceipt.receipt,
      paidAtCounter: 0,
      paidOnline: 10_000,
      counterReference: null,
    },
  },
};
export const labPlanPickup = {
  readAt: labFanSold.serverTime,
  deposit: labFanSold,
  /** Its shop has moved since (FQ176). */
  moved: { ...labFanSold, pickup: { ...labFanSold.pickup, movedTo: labNewAddress } },
  paidUp: { ...labFanSold, amountDue: 0, plan: { ...labFanSold.plan, paidOnline: 10_000 } },
  /** Two of them: every sum is for both. */
  two: {
    ...labFanSold,
    quantity: 2,
    total: 20_000,
    amountDue: 14_000,
    plan: { ...labFanSold.plan, finalPrice: 20_000, paidOnline: 6_000 },
  },
  lateAt: "2026-12-12T09:00:00.000Z",
  late: { ...labFanSold, serverTime: "2026-12-12T09:00:00.000Z", plan: { ...labFanSold.plan, late: true } },
  endedAt: "2026-12-08T11:00:00.000Z",
  ended: {
    ...labFanSold,
    state: "resolved" as const,
    amountDue: 0,
    serverTime: "2026-12-08T11:00:00.000Z",
    plan: { ...labFanSold.plan, ended: "not_supplied" as const },
  },
  refund: { state: "in_progress" as const, amount: 3_000 },
  /** Mes réservations on 12 December: the fan nobody came for yet, and a plan's rice paid in full, until the 14th. */
  listed: [
    labFanListed,
    {
      ...labFanListed,
      id: "res_riz_plan",
      reference: "H2NV-9HRC",
      title: labRice.entry.title,
      photo: listPhoto(labRice.entry),
      amountDue: 0,
      deadline: "2026-12-14T18:00:00.000Z",
    },
  ],
};

/** M13 · A shop writes the fan's plan on Tuesday 1 December (Stage 6, slice 7), as handoff 8's F12 to F14 draw it,
 * but for the pieces: up to three each, and no minimum, as the founder's drawing of 30 December 2026 has it (ADR-098). */
const editorLimits: PlanLimits = {
  tiersMin: 2,
  tiersMax: 4,
  runsDaysMin: 1,
  runsDaysMax: 14,
  pickupWithinDays: 7,
  pickupDaysMin: 3,
  pickupDaysMax: 14,
  pickupDaysUsual: 7,
  maxEach: 50,
};
const editorFields: PlanFields = {
  warranty: "6",
  places: "30",
  each: "3",
  minimum: "",
  rows: [
    { from: "", price: "15 000" },
    { from: "10", price: "13 500" },
    { from: "20", price: "12 000" },
    { from: "30", price: "10 000" },
  ],
  starting: "",
  upfront: "deposit",
  deposit: "3 000",
  endDay: "2026-12-04",
  endTime: "18 h",
  pickupFrom: "",
  pickupUntil: "",
};
const editorProblem = (field: string, problem: string, more: Partial<PlanProblem> = {}): PlanProblem => ({
  field,
  problem,
  row: null,
  least: null,
  most: null,
  earliest: null,
  latest: null,
  ...more,
});
const editorEdition: PlanEdition = {
  hash: "0".repeat(64),
  places: 30,
  each: 3,
  warrantyMonths: 6,
  highest: 15_000,
  lowest: 10_000,
  upfront: { kind: "deposit", amount: 3_000, fees: 0 },
  closesAt: "2026-12-04T18:00:00Z",
  cancelBefore: "2026-12-04T18:00:00Z",
  pickup: { from: "2026-12-05T08:00:00Z", until: "2026-12-11T18:00:00Z" },
  online: 3_000,
  counter: 7_000,
};
export const labEditor = {
  now: "2026-12-01T09:03:00Z",
  card: { id: "var_ventilateur", title: labFan.entry.title, attributes: [] } satisfies OwnCard,
  free: "38",
  limits: editorLimits,
  fields: editorFields,
  /** A second price that isn't lower, a third for no more pieces, and a deposit outside its sums. */
  wrong: {
    ...editorFields,
    rows: [
      { from: "", price: "15 000" },
      { from: "10", price: "15 500" },
      { from: "10", price: "12 000" },
    ],
    deposit: "5 000",
  } satisfies PlanFields,
  problems: [
    editorProblem("tiers", "not_falling", { row: 2 }),
    editorProblem("tiers", "not_rising", { row: 3 }),
    editorProblem("deposit_xof", "too_high", { most: 3_500 }),
  ],
  short: [editorProblem("places", "not_enough_stock", { most: 22 })],
  /** Fewer pieces than each buyer may take. */
  tooMany: { ...editorFields, places: "2" } satisfies PlanFields,
  tooManyEach: [editorProblem("max_each", "too_high", { most: 2 })],
  /** The shop sells it for less today than the plan's first price. */
  aboveDay: [editorProblem("tiers", "above_day_price", { row: 1, most: 14_000 })],
  /** Its terms in the shop's own words (slice 12), and what the server hears of them: the day has no one value. */
  words:
    "30 pièces, garantie 6 mois, 15 000 au début, 13 500 à partir de 10, acompte 3 000, ça finit la semaine prochaine",
  said: {
    heard: {
      places: 30,
      warranty_months: 6,
      tiers: [
        { from: 1, unit_xof: 15_000 },
        { from: 10, unit_xof: 13_500 },
      ],
      upfront: "deposit",
      deposit_xof: 3_000,
    },
    unsure: ["closes_on"],
  } satisfies Pick<CampaignGuidanceBody, "heard" | "unsure">,
  deposit: { least: 2_000, most: 3_000, step: 500 } satisfies PlanCheck["deposit"],
  wrongDeposit: { least: 2_500, most: 3_500, step: 500 } satisfies PlanCheck["deposit"],
  edition: editorEdition,
  /** The full price paid now: nothing is left for the counter. */
  inFull: {
    ...editorEdition,
    upfront: { kind: "full", amount: 15_000, fees: 0 },
    online: 10_000,
    counter: 0,
  } satisfies PlanEdition,
  published: {
    id: "pl_ventilateur",
    title: labFan.entry.title,
    places: 30,
    closesAt: editorEdition.closesAt,
    serverTime: "2026-12-01T09:05:00Z",
  },
};

/** Boutique A's own Plans d'offre (M14, M15): the fan's, in handoff 8's own figures, on the days that follow; then one that
 * missed its minimum and one that opens the next day, for Offres. */
const fanPlan: ShopPlan = {
  id: "pl_ventilateur",
  state: "open",
  simulated: true,
  card: labEditor.card,
  condition: "new",
  confirmed: 24,
  beingPaid: 3,
  free: 3,
  places: 30,
  minimum: 5,
  maxEach: 1,
  price: 12_000,
  maximum: 15_000,
  finalPrice: null,
  opensAt: "2026-12-01T09:05:00Z",
  closesAt: "2026-12-04T18:00:00Z",
  stops: [],
  registration: "bpr_ventilateur",
  warrantyMonths: 6,
  tiers: [
    { from: 5, price: 15_000 },
    { from: 10, price: 13_500 },
    { from: 20, price: 12_000 },
    { from: 30, price: 10_000 },
  ],
  upfront: { kind: "deposit", amount: 3_000, fees: 0 },
  pickup: { from: "2026-12-05T08:00:00Z", until: "2026-12-11T18:00:00Z" },
  spot: { address: "Rue du marché", landmark: "En face de la pharmacie" },
  next: { missing: 6, price: 10_000 },
  resultAt: "2026-12-04T18:10:00Z",
  ifCancelled: { buyers: 24, back: 72_000 },
  back: null,
  result: null,
  stoppedWhy: null,
  cancelled: null,
  serverTime: "2026-12-04T11:00:00Z",
};
const fanOver = { beingPaid: 0, free: 0, price: null, next: null, ifCancelled: null } satisfies Partial<ShopPlan>;
const fanSold: ShopPlan = {
  ...fanPlan,
  ...fanOver,
  state: "successful",
  confirmed: 30,
  finalPrice: 10_000,
  result: {
    pieces: 30,
    buyers: 30,
    online: 90_000,
    left: 210_000,
    toHandOver: 30,
    handedOver: 0,
    late: 0,
    onHold: 0,
    ended: 0,
  },
  serverTime: "2026-12-04T18:12:00Z",
};
/** As shops write them since 30 December 2026 (ADR-098). */
const eachThree = {
  minimum: 1,
  maxEach: 3,
  tiers: [
    { from: 1, price: 15_000 },
    { from: 10, price: 13_500 },
    { from: 20, price: 12_000 },
    { from: 30, price: 10_000 },
  ],
} satisfies Partial<ShopPlan>;
export const labShopPlans = {
  running: fanPlan,
  full: {
    ...fanPlan,
    confirmed: 28,
    beingPaid: 2,
    free: 0,
    next: { missing: 2, price: 10_000 },
    ifCancelled: { buyers: 28, back: 84_000 },
  },
  /** Someone left a plan that was full. */
  reopened: {
    ...fanPlan,
    confirmed: 29,
    beingPaid: 0,
    free: 1,
    next: { missing: 1, price: 10_000 },
    ifCancelled: { buyers: 29, back: 87_000 },
  },
  /** Up to three pieces each, and no minimum: 24 pieces of 15 buyers, the first of them, nobody at the end, and what it
   * sold. */
  several: { ...fanPlan, ...eachThree, confirmed: 24, ifCancelled: { buyers: 15, back: 72_000 } },
  severalNone: {
    ...fanPlan,
    ...eachThree,
    confirmed: 0,
    beingPaid: 0,
    free: 30,
    price: 15_000,
    next: { missing: 10, price: 13_500 },
    ifCancelled: { buyers: 0, back: 0 },
    serverTime: "2026-12-01T11:00:00Z",
  },
  nobody: {
    ...fanPlan,
    ...fanOver,
    ...eachThree,
    state: "unsuccessful",
    confirmed: 0,
    back: { buyers: 0, back: 0 },
    serverTime: "2026-12-04T18:12:00Z",
  },
  severalSold: {
    ...fanSold,
    ...eachThree,
    result: {
      pieces: 30,
      buyers: 18,
      online: 90_000,
      left: 210_000,
      toHandOver: 18,
      handedOver: 0,
      late: 0,
      onHold: 0,
      ended: 0,
    },
  },
  /** Under the pieces it needs. */
  early: {
    ...fanPlan,
    confirmed: 4,
    beingPaid: 0,
    free: 26,
    price: 15_000,
    next: { missing: 6, price: 13_500 },
    ifCancelled: { buyers: 4, back: 12_000 },
    serverTime: "2026-12-02T11:00:00Z",
  },
  soon: {
    ...fanPlan,
    state: "scheduled",
    confirmed: 0,
    beingPaid: 0,
    free: 30,
    price: 15_000,
    opensAt: "2026-12-02T08:00:00Z",
    next: { missing: 10, price: 13_500 },
    ifCancelled: { buyers: 0, back: 0 },
    serverTime: "2026-12-01T09:05:00Z",
  },
  short: { ...fanPlan, stops: ["units_missing"] },
  /** The shop has moved, and hasn't confirmed yet where its new buyers collect (FQ176). */
  moved: { ...fanPlan, stops: ["address_changed"], spot: labNewAddress },
  halted: {
    ...fanPlan,
    stops: ["stopped"],
    stoppedWhy: "Nous vérifions la garantie annoncée avec vous avant d’accepter d’autres acheteurs.",
  },
  verifying: {
    ...fanPlan,
    state: "verifying",
    confirmed: 28,
    beingPaid: 2,
    free: 0,
    next: null,
    ifCancelled: { buyers: 28, back: 84_000 },
    serverTime: "2026-12-04T18:02:00Z",
  },
  sold: fanSold,
  /** The day after the last one: two pieces nobody came for, one held by a customer's case, one not supplied. */
  exceptions: {
    ...fanSold,
    result: {
      pieces: 30,
      buyers: 30,
      online: 87_000,
      left: 21_000,
      toHandOver: 3,
      handedOver: 26,
      late: 2,
      onHold: 1,
      ended: 1,
    },
    serverTime: "2026-12-12T09:00:00Z",
  },
  missed: {
    ...fanPlan,
    ...fanOver,
    state: "unsuccessful",
    confirmed: 3,
    back: { buyers: 3, back: 9_000 },
    serverTime: "2026-12-04T18:12:00Z",
  },
  cancelled: {
    ...fanPlan,
    ...fanOver,
    state: "cancelled",
    confirmed: 17,
    back: { buyers: 17, back: 51_000 },
    cancelled: { at: "2026-12-03T15:00:00Z", byShop: true, why: null },
    serverTime: "2026-12-03T15:05:00Z",
  },
} satisfies Record<string, ShopPlan>;

/** M24 · Mon audience: what the server counts for Maison Awa this month; and the QR code of its page in Gounghin, as the
 * public site draws it, kept here because the emulator has no network. */
export const labAudience = {
  counts: { followers: 428, newFollowers: 32, visits: 1_240, productViews: 786 },
  none: { followers: 0, newFollowers: 0, visits: 6, productViews: 1 },
  code: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAUgAAAFIAQAAAAAab1qeAAABj0lEQVR42u2aQXLDQAgEqfz/z8SOFmbkk8DHtFxlW1pOXcAMu4p8egWRRBJJJJGfkXFdr5v3d16/79teeV0/8fT6z5Eh/H88z90FUyvwnPHsdKwMjeJ5VuC54Hmy8wC8nsDzm/ysfvr3CJ5f9k+TIscLzylP6fvnB31f8GzzdEQojhzdFuE56p+SpMKpnkp+jnm226zuaQaK/jmu9zaeKUsfp32Sn4v+GWWT9L8HJXjO9d1sktzSqXj0aF7vaXWv0ciJwvM5T3XKHt/DHsNzyvM4JKt17wHwHOdn7YaY4qufwnOqR2Xq2yndkKLv83qvuagHJbl59GilRykLKjXSJj08p/4zXeUjlajU+6J/ttf0tUh4Lv28WaYWfKt+eM76pwbN3rPXGjxn9Z6340z39FX18JztLylNbYJXscNzqO8l7JqSwpspPGf1nnlPydvWCPW+P3/X8Ud41sJzwzPCR6ToQ054Lnma6+zzOPaX9u+HhG/e1fYS+bl/PyT1QoOlK/m585+8dUwkkUQS+TjyF/uOR0BBmY2HAAAAAElFTkSuQmCC",
};

/** « Les boutiques » and « Mes boutiques » (ADR-100): the founder's own example of 31 December 2026, his shops, their zones and
 * what each sells; no photo, as every fixture (FQ19). */
const kinds = {
  food: { id: "cat_alimentation", name: "Alimentation" },
  tech: { id: "cat_electronique", name: "Électronique" },
  home: { id: "cat_maison", name: "Maison" },
  wear: { id: "cat_mode", name: "Mode" },
};
const shopCard = (id: string, name: string, zone: string, categories: { id: string; name: string }[]) => ({
  id: `bq_${id}`,
  name,
  zone,
  closed: false,
  photo: null,
  categories,
});
const debbyShop = shopCard("debby", "Debby Shop", "Gounghin", [kinds.tech, kinds.food]);
const wendShop = shopCard("wend", "Maison Wend", "Pissy", [kinds.home]);
const fasoShop = shopCard("faso", "Faso Market", "Patte d’Oie", [kinds.food]);
const elegance = shopCard("elegance", "Élégance Faso", "Gounghin", [kinds.wear]);
const newsShop = ({ id, name }: { id: string; name: string }) => ({
  id,
  name,
  zone: { id: "zone_gounghin", name: "Gounghin" },
});
const newsAt = "2026-12-02T09:40:00.000Z";
const nowPrice = (amount: number) => ({
  id: `prq_${String(amount)}`,
  amount,
  confirmedAt: "2026-12-02T09:20:00.000Z",
  expiresAt: "2026-12-03T09:20:00.000Z",
});
export const labShops = {
  zones: ["Gounghin", "Pissy", "Patte d’Oie"],
  categories: [kinds.food, kinds.tech, kinds.home, kinds.wear],
  all: [debbyShop, elegance, fasoShop, wendShop],
  /** Those that sell food. */
  food: [debbyShop, fasoShop],
  followed: [debbyShop, wendShop, fasoShop],
  /** Its owner closed it since. */
  closed: [debbyShop, { ...wendShop, closed: true }],
  now: newsAt,
  news: [
    {
      id: "news_prix",
      kind: "price_drop" as const,
      at: "2026-12-02T09:20:00.000Z",
      shop: newsShop(debbyShop),
      more: 3,
      entry: dayEntry(oil5.id, oil5.title),
      before: 6_200,
      price: nowPrice(5_700),
    },
    {
      id: "news_plan",
      kind: "new_plan" as const,
      at: "2026-12-02T08:15:00.000Z",
      shop: newsShop(wendShop),
      more: 0,
      plan: { ...labPlans.fan, simulated: false },
    },
    {
      id: "news_retour",
      kind: "back_in_stock" as const,
      at: "2026-12-01T17:05:00.000Z",
      shop: newsShop(fasoShop),
      more: 0,
      entry: dayRice,
      available: true,
      price: nowPrice(14_500),
    },
    {
      id: "news_nouveau",
      kind: "new_product" as const,
      at: "2026-11-30T10:30:00.000Z",
      shop: newsShop(fasoShop),
      more: 0,
      entry: dayEntry(broken25.id, broken25.title),
      available: true,
      price: null,
    },
  ],
  /** What was news and has ended since: a plan at its final price, a product sold out. */
  over: [
    {
      id: "news_plan_fini",
      kind: "new_plan" as const,
      at: "2026-11-28T08:15:00.000Z",
      shop: newsShop(wendShop),
      more: 0,
      plan: { ...labPlans.fan, simulated: false, state: "successful" as const, price: null, finalPrice: 12_000 },
    },
    {
      id: "news_epuise",
      kind: "back_in_stock" as const,
      at: "2026-11-27T10:30:00.000Z",
      shop: newsShop(fasoShop),
      more: 0,
      entry: dayRice,
      available: false,
      price: null,
    },
  ],
};

/** Plans d'achat (B15, B33, B34; Stage 7, slice 2), as the contract's mock has them (packages/contracts/src/fixtures/
 * buying-plans.ts) on Thursday 3 December 2026 at 10:00: Ben's television, which Debby joined with Gounghin and Pissy and
 * three shops answered; Karim's generator; Debby's own freezer; and Ben's rice, closed that morning. */
const wantedAt = "2026-12-03T10:00:00Z";
const offerFor = (
  id: string,
  title: string,
  shop: TheirPlan["shop"],
  [maximum, price, lowest]: [number, number, number],
  [confirmed, places]: [number, number],
  closesAt: string,
): TheirPlan =>
  labPlan({
    id,
    entry: planEntry(`var_${id}`, title),
    shop,
    price,
    maximum,
    lowest,
    upfront: { kind: "deposit", amount: 20_000, fees: 0, total: 20_000 },
    confirmed,
    places,
    minimum: 1,
    closesAt,
  });
const shopAt = (name: string, zone: { id: string; name: string }): TheirPlan["shop"] => ({
  publicId: `bq_${zone.id}`,
  name,
  zone: zone.name,
  zoneId: zone.id,
});
const awaOffer = offerFor(
  "pl_televiseur_awa",
  "Ecranor 43 pouces",
  shopAt("Maison Awa", gounghin),
  [120_000, 110_000, 105_000],
  [8, 15],
  "2026-12-05T18:00:00Z",
);
const wendOffer = offerFor(
  "pl_televiseur_wend",
  "Télésahel 43 pouces",
  shopAt("Wend Électronique", pissy),
  [118_000, 118_000, 112_000],
  [5, 12],
  "2026-12-06T18:00:00Z",
);
const issaOffer = offerFor(
  "pl_televiseur_issa",
  "Ecranor 43 pouces",
  shopAt("Boutique Issa", ouaga2000),
  [115_000, 105_000, 95_000],
  [6, 20],
  "2026-12-05T18:00:00Z",
);
const tvWanted: TheirWanted = {
  id: "pa_7Qm4Tz2Wc8",
  state: "open",
  entry: { kind: "family", id: "prd_smart_tv_43", title: "Téléviseur 43 pouces", attributes: [], required: [] },
  details: [
    { label: "Écran", display: "43 pouces" },
    { label: "Wi-Fi", display: "Oui", yes: true },
  ],
  condition: "new",
  desired: 110_000,
  creator: "Ben",
  interested: 46,
  proposals: 3,
  takesMembers: true,
  endsAt: "2026-12-31T09:20:00Z",
  zones: [gounghin, pissy, patteDoie, ouaga2000],
  role: null,
  myZones: [],
  version: 1,
  answersTo: wantedAt,
  offers: [awaOffer, wendOffer, issaOffer].map((plan) => ({ plan, inZones: null, place: null })),
  serverTime: wantedAt,
};
const wanted = (more: Partial<TheirWanted>): TheirWanted => ({ ...tvWanted, ...more });
const generatorWanted = wanted({
  id: "pa_2Kd9Hs6Vx3",
  entry: { kind: "family", id: "prd_groupe", title: "Groupe électrogène 2 kVA", attributes: [], required: [] },
  details: [],
  desired: 160_000,
  creator: "Karim",
  interested: 21,
  proposals: 1,
  offers: [],
});
const freezerWanted = wanted({
  id: "pa_5Wn8Rb3Jf6",
  entry: { kind: "family", id: "prd_congelateur", title: "Congélateur 100 L", attributes: [], required: [] },
  details: [],
  condition: "either",
  desired: 95_000,
  creator: "Debby",
  interested: 12,
  proposals: 0,
  endsAt: "2026-12-24T12:10:00Z",
  zones: [gounghin, patteDoie],
  role: "creator",
  myZones: [gounghin, patteDoie],
  offers: [],
});
export const labWanted = {
  now: wantedAt,
  tv: tvWanted,
  /** Debby joined it, and takes part in Maison Awa's offer. */
  joined: wanted({
    interested: 47,
    role: "member",
    myZones: [gounghin, pissy],
    offers: [
      { plan: awaOffer, inZones: true, place: "confirmed" },
      { plan: wendOffer, inZones: true, place: null },
      { plan: issaOffer, inZones: false, place: null },
    ],
  }),
  generator: generatorWanted,
  mine: freezerWanted,
  /** Closed by its creator this morning, its one offer going on. */
  closed: wanted({
    id: "pa_9Lc5Yp7Md4",
    state: "closed",
    entry: { ...labRice.entry, id: "var_riz" },
    details: [],
    desired: 11_500,
    interested: 9,
    proposals: 1,
    takesMembers: false,
    zones: [pissy, gounghin],
    offers: [{ plan: labRice, inZones: null, place: null }],
  }),
  /** Mon Bro removed it: only those who were in it read it, without its creator's name. */
  removed: {
    ...generatorWanted,
    state: "removed" as const,
    creator: null,
    takesMembers: false,
    zones: [patteDoie, ouaga2000],
    role: "member" as const,
    myZones: [patteDoie],
  },
};

/** The same television as Maison Awa · Gounghin reads it (M23): 38 of the 47 can collect there. */
const shopWanted = (more: Partial<ShopWanted> = {}): ShopWanted => ({
  id: tvWanted.id,
  entry: tvWanted.entry,
  details: tvWanted.details,
  condition: "new",
  desired: tvWanted.desired,
  creator: "Ben",
  zone: "Gounghin",
  here: 38,
  everywhere: 47,
  endsAt: tvWanted.endsAt,
  zones: [
    { zone: gounghin, count: 38 },
    { zone: pissy, count: 32 },
    { zone: patteDoie, count: 26 },
    { zone: ouaga2000, count: 19 },
  ],
  matches: [
    {
      registration: "bpr_tv_a",
      card: { id: "var_tv_a", title: "Hisense 43 pouces", attributes: [] },
      condition: "new",
      plan: null,
    },
  ],
  answer: null,
  serverTime: wantedAt,
  ...more,
});
export const labShopWanted = {
  toAnswer: shopWanted(),
  /** Two of its products fit, and one has a Plan d'offre that runs. */
  running: shopWanted({
    matches: [
      {
        registration: "bpr_tv_a",
        card: { id: "var_tv_a", title: "Hisense 43 pouces", attributes: [] },
        condition: "new",
        plan: { id: "pl_awa", canAnswer: true },
      },
      {
        registration: "bpr_tv_b",
        card: { id: "var_tv_b", title: "Samsung 43 pouces", attributes: [] },
        condition: "new",
        plan: null,
      },
    ],
  }),
  answered: shopWanted({
    matches: [
      {
        registration: "bpr_tv_a",
        card: { id: "var_tv_a", title: "Hisense 43 pouces", attributes: [] },
        condition: "new",
        plan: { id: "pl_awa", canAnswer: false },
      },
    ],
    answer: "pl_awa",
  }),
  /** On Accueil: one to answer, and one it answered. */
  lines: [
    { ...shopWanted(), answered: false },
    {
      ...shopWanted({
        id: generatorWanted.id,
        entry: generatorWanted.entry,
        desired: generatorWanted.desired,
        here: 12,
      }),
      answered: true,
    },
  ],
};
