// S05's price drops held from a shop's followers, for Studio's smoke tests, where the contract's examples don't give them
// (e2e/fixtures.ts says how the test front serves them, and e2e/geography.spec.ts checks each against the contract). On
// Thursday 3 December, Alimentation Wend · Pissy typed 1 430 F CFA for its rice at 14 300, a zero forgotten; Maison Awa ·
// Gounghin sells off its oil. The ids of the branches, their zones and the products are planted: none reaches a page.
import type { WebFixture } from "./fixtures.ts";

const list = { operation: "listStudioPriceDrops", method: "GET", path: "/v1/studio/price-drops", status: 200 } as const;
const command = {
  operation: "showStudioPriceDrop",
  method: "POST",
  path: "/v1/studio/price-drops/{price_id}/publication",
} as const;
const refused = (status: number, code: string, message: string, reference: string): WebFixture => ({
  ...command,
  status,
  body: { code, message, request_id: reference },
});

const riz = {
  id: "rq_wend_riz_25kg",
  version: 3,
  variant: {
    id: "var_riz_parfume_marque_du_marche_25kg",
    title: "Riz parfumé Marque du Marché · sac de 25 kg",
    brand: "Marque du Marché",
    grade: "parfumé",
    generic: false,
    pack: { count: 1, size: { value: 25, unit: "kg" }, container: "sac" },
    attributes: [],
  },
  shop: {
    branch_id: "br_alimentation_wend_pissy",
    name: "Alimentation Wend",
    zone: { id: "zone_pissy", name: "Pissy" },
  },
  before_xof: 14_300,
  amount_xof: 1_430,
  lowered_at: "2026-12-03T11:00:00Z",
  expires_at: "2026-12-04T11:00:00Z",
};
const huile = {
  id: "rq_awa_huile_5l",
  version: 7,
  variant: {
    id: "var_huile_vegetale_5l",
    title: "Huile végétale · 5 L",
    generic: true,
    pack: { count: 1, size: { value: 5, unit: "l" }, container: "bidon" },
    attributes: [],
  },
  shop: { branch_id: "br_maison_awa_gounghin", name: "Maison Awa", zone: { id: "zone_gounghin", name: "Gounghin" } },
  before_xof: 5_700,
  amount_xof: 2_500,
  lowered_at: "2026-12-03T09:20:00Z",
  expires_at: "2026-12-04T09:20:00Z",
};
const NOON = "2026-12-03T12:00:00Z";
const both = { items: [riz, huile], server_time: NOON };
const oil = { items: [huile], server_time: NOON };

export const DROP_FIXTURES: Readonly<Record<string, WebFixture>> = {
  "web-drops": { ...list, body: { ...both, next_cursor: "page-2" } },
  // Read again once the rice's is shown, or gone some other way.
  "web-drops-then-oil": { ...list, body: oil, inTurn: [both, oil] },
  // Read again once the shop changed the rice's price: another amount, another version.
  "web-drops-then-changed": {
    ...list,
    body: { ...both, items: [{ ...riz, version: 4, amount_xof: 6_000 }, huile] },
    inTurn: [both, { ...both, items: [{ ...riz, version: 4, amount_xof: 6_000 }, huile] }],
  },
  "web-drops-then-none": {
    ...list,
    body: { items: [], server_time: NOON },
    inTurn: [oil, { items: [], server_time: NOON }],
  },
  "web-drop-shown": { ...command, status: 201, body: riz },
  "web-drop-changed": refused(
    409,
    "VERSION_CONFLICT",
    "Ces informations ont été modifiées entre-temps. Recharger la page avant de réessayer.",
    "req_web_drop_version",
  ),
  "web-drop-gone": refused(
    409,
    "STATE_CONFLICT",
    "Cette action n’est plus possible dans l’état actuel.",
    "req_web_drop_state",
  ),
  "web-drop-forbidden": refused(
    403,
    "FORBIDDEN",
    "Ce compte n’a pas le droit de faire cette action.",
    "req_web_drop_forbidden",
  ),
};
