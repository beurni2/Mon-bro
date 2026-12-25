// S05's checks of the day's prices for Studio's smoke tests, where the contract's examples don't give them
// (e2e/fixtures.ts says how the test front serves them, and e2e/geography.spec.ts checks each against the
// contract). The story is the contract's own (packages/contracts src/fixtures/price-inquiries.ts): on
// Thursday 3 December, two prices are drawn, Maison Awa · Gounghin's oil and Alimentation Wend · Pissy's
// rice, confirmed at 11:00 for 14 300 F CFA; the operator goes there at 15:10. The ids of the branch, its
// zone and the product, and the operator's, are planted to show they never reach a page.
import type { WebFixture } from "./fixtures.ts";

const list = {
  operation: "listStudioPriceChecks",
  method: "GET",
  path: "/v1/studio/price-checks",
  status: 200,
} as const;
const read = {
  operation: "getStudioPriceCheck",
  method: "GET",
  path: "/v1/studio/price-checks/{check_id}",
  status: 200,
} as const;
const record = {
  operation: "recordStudioPriceCheck",
  method: "POST",
  path: "/v1/studio/price-checks/{check_id}/result",
  status: 201,
} as const;

const error = (code: string, message: string, requestId: string, param?: string) => ({
  code,
  message,
  request_id: requestId,
  ...(param === undefined ? {} : { param }),
});

const ben = { user_id: "usr_founder", display_name: "Ben" };
const figure = { honoured: 17, different_amount: 3, unavailable: 2 };
const open = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const riz = {
  id: "chk_wend_riz_25kg",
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
  amount_xof: 14_300,
  confirmed_at: "2026-12-03T11:00:00Z",
  expires_at: "2026-12-04T11:00:00Z",
};
const huile = {
  id: "chk_maison_awa_huile_5l",
  variant: {
    id: "var_huile_vegetale_5l",
    title: "Huile végétale · 5 L",
    generic: true,
    pack: { count: 1, size: { value: 5, unit: "l" }, container: "bidon" },
    attributes: [],
  },
  shop: { branch_id: "br_maison_awa_gounghin", name: "Maison Awa", zone: { id: "zone_gounghin", name: "Gounghin" } },
  amount_xof: 5_700,
  confirmed_at: "2026-12-03T09:20:00Z",
  expires_at: "2026-12-04T09:20:00Z",
};
const NOON = "2026-12-03T12:00:00Z";
const VISIT = "2026-12-03T15:10:00Z";

const toCheck = {
  ...riz,
  place: {
    address: "Avenue Kadiogo, porte 212",
    landmark: "En face de la pharmacie du marché",
    hours: open.map((day) => ({ day, opens: "08:00", closes: "18:30" })),
  },
  current: true,
  server_time: NOON,
};
const result = { by: ben, recorded_at: VISIT };
const honoured = {
  ...toCheck,
  result: { ...result, outcome: "honoured", price_withdrawn: false },
  server_time: VISIT,
};
const withdrawn = {
  ...toCheck,
  current: false,
  result: {
    ...result,
    outcome: "different_amount",
    note: "14 800 F demandés à la caisse.",
    price_withdrawn: true,
  },
  server_time: VISIT,
};
// The shop changed its price while the operator was on the way back: nothing left to take down.
const held = { ...withdrawn, result: { ...withdrawn.result, price_withdrawn: false } };

export const CHECK_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // The day's prices, with a next page.
  "web-checks-day": {
    ...list,
    body: { items: [huile, riz], ...figure, next_cursor: "page-2", server_time: NOON },
  },
  // The next morning: the oil's 24 hours ended and its shop confirmed the same amount again; the rice's haven't.
  "web-checks-again": {
    ...list,
    body: { items: [huile, riz], ...figure, server_time: "2026-12-04T09:30:00Z" },
  },
  // The checks done, each result once, the last first.
  "web-checks-done": {
    ...list,
    body: {
      items: [
        { ...riz, outcome: "different_amount", recorded_at: VISIT },
        { ...huile, outcome: "honoured", recorded_at: "2026-12-03T14:20:00Z" },
        { ...riz, id: "chk_wend_riz_hier", outcome: "unavailable", recorded_at: "2026-12-02T16:00:00Z" },
      ],
      ...figure,
      server_time: "2026-12-03T16:00:00Z",
    },
  },
  // A page past the first whose prices were all checked or ended since, then the first page.
  "web-checks-page-emptied": {
    ...list,
    body: { items: [], ...figure, server_time: NOON },
    inTurn: [
      { items: [], ...figure, server_time: NOON },
      { items: [huile, riz], ...figure, server_time: NOON },
    ],
  },
  // A cursor the API no longer takes.
  "web-checks-bad-cursor": {
    ...list,
    status: 422,
    body: error("INVALID_REQUEST", "La demande est incomplète ou mal formée.", "req_web_checks_cursor", "cursor"),
  },
  // One price, and the same read again once its result is recorded.
  "web-check": { ...read, body: toCheck },
  "web-check-then-honoured": { ...read, body: honoured, inTurn: [toCheck, honoured] },
  "web-check-withdrawn": { ...read, body: withdrawn },
  "web-check-then-withdrawn": { ...read, body: withdrawn, inTurn: [toCheck, withdrawn] },
  "web-check-then-held": { ...read, body: held, inTurn: [toCheck, held] },
  // The shop changed its price at 14:00; or its 24 hours ended.
  "web-check-moved": { ...read, body: { ...toCheck, current: false, server_time: "2026-12-03T14:00:00Z" } },
  "web-check-expired": { ...read, body: { ...toCheck, current: false, server_time: "2026-12-04T11:00:00Z" } },
  // Its 24 hours ended, and the shop confirmed the same amount again: still the shop's price.
  "web-check-again": { ...read, body: { ...toCheck, server_time: "2026-12-04T12:00:00Z" } },
  "web-check-missing": {
    ...read,
    status: 404,
    body: error("NOT_FOUND", "Cet élément est introuvable.", "req_web_check_missing"),
  },
  "web-check-recorded": { ...record, body: withdrawn },
  // Another administrator recorded a result first.
  "web-check-already-recorded": {
    ...record,
    status: 409,
    body: error("STATE_CONFLICT", "Cette action n’est plus possible dans l’état actuel.", "req_web_check_state"),
  },
  "web-check-gone": {
    ...record,
    status: 404,
    body: error("NOT_FOUND", "Cet élément est introuvable.", "req_web_check_gone"),
  },
  "web-check-forbidden": {
    ...record,
    status: 403,
    body: error("FORBIDDEN", "Ce compte n’a pas le droit de faire cette action.", "req_web_check_forbidden"),
  },
};
