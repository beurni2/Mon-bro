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
  phone: "00000027",
  phoneSuffix: "27",
  code: "482916",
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
