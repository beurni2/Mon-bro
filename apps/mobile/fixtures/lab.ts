// The Lab's data: the specs' fixtures only (Ben, his zones, Boutique A · Gounghin's fan, Maison
// Awa · Gounghin), and a synthetic number ending in 27 as handoff 1's frames show it (T60: no real
// person's number).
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
type Status = "submitted" | "needs_information" | "approved" | "restricted" | "rejected" | "draft";
const at = "2026-12-02T09:05:00.000Z";
export function labMerchant(
  status: Status,
  more: {
    reason?: string;
    requested_items?: ("branch_photo" | "branch_address")[];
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
      missing:
        more.eligibility === "eligible"
          ? []
          : (["settlement_identity", "operational_readiness", "paid_feature"] as const),
    },
    version: 2,
    created_at: at,
  };
}
