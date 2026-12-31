// S04 / Détails de boutiques signalés' answers for Studio's smoke tests that the contract's examples don't give
// (e2e/fixtures.ts says how the test front serves them, and e2e/geography.spec.ts checks each against the contract;
// ADR-092). The story is the contract's own (packages/contracts src/fixtures/support.ts): on 2 December at 09:40, a
// buyer reports what Alimentation Wend · Pissy says of its rice, written and recorded, for a phone number in the
// recording; Ben hides it at 10:20. The queue adds two more of the same world: a recording alone, and words alone the
// shop has changed since. Nothing says who reported (T9); the details', the products' and the merchants' ids are
// planted to show they never reach a page.
import type { WebFixture } from "./fixtures.ts";
import { STORAGE } from "./photo-fixtures.ts";

const ben = { user_id: "usr_founder", display_name: "Ben" };
const READ = "2026-12-02T10:00:00Z";

const list = {
  operation: "listStudioDetailsReports",
  method: "GET",
  path: "/v1/studio/details-reports",
  status: 200,
} as const;
const read = {
  operation: "getStudioDetailsReport",
  method: "GET",
  path: "/v1/studio/details-reports/{report_id}",
  status: 200,
} as const;
const hear = {
  operation: "getStudioDetailsRecording",
  method: "GET",
  path: "/v1/studio/details-reports/{report_id}/recording",
  status: 200,
} as const;
const decide = {
  operation: "decideStudioDetailsReport",
  method: "POST",
  path: "/v1/studio/details-reports/{report_id}/decision",
  status: 201,
} as const;

const error = (code: string, message: string, requestId: string, param?: string) => ({
  code,
  message,
  request_id: requestId,
  ...(param === undefined ? {} : { param }),
});

const wendPissy = {
  id: "br_alimentation_wend_pissy",
  merchant_id: "mer_alimentation_wend",
  name: "Alimentation Wend",
  zone: { id: "zone_pissy", name: "Pissy" },
};
const awaGounghin = {
  id: "br_maison_awa_gounghin",
  merchant_id: "mer_maison_awa",
  name: "Maison Awa",
  zone: { id: "zone_gounghin", name: "Gounghin" },
};

/** What every report here says, but the product, the words, the recording and the reporter's note. */
const about = {
  id: "rpt_details_wend_riz",
  state: "open",
  details_id: "sdt_alimentation_wend_riz_25kg",
  branch: wendPissy,
  saved_at: "2026-12-02T08:40:00Z",
  shown: true,
  hidden: false,
  reason: "contact_details",
  received_at: "2026-12-02T09:40:00Z",
};
const report = {
  ...about,
  variant: { id: "var_riz_parfume_25kg", title: "Riz parfumé Marque du Marché · 25 kg" },
};
// The contract's report: words and a recording.
const riceOpen = {
  ...report,
  shop_note: "Riz de cette année, sac bien fermé.\nOn peut le mettre sur ta moto.",
  voice: { seconds: 14 },
  note: "La boutique donne son numéro dans l’enregistrement.",
};
const hiddenReason = "Numéro de téléphone donné dans l’enregistrement.";
const riceHidden = {
  ...riceOpen,
  state: "decided",
  shown: false,
  hidden: true,
  decision: { outcome: "hidden", reason: hiddenReason, by: ben, decided_at: "2026-12-02T10:20:00Z" },
};
const oil = {
  ...report,
  id: "rpt_details_awa_huile",
  details_id: "sdt_maison_awa_huile_5l",
  branch: awaGounghin,
  variant: { id: "var_huile_5l", title: "Huile végétale Marque du Marché · 5 L" },
  reason: "abusive",
  received_at: "2026-12-02T09:45:00Z",
};
// A recording alone, reported with no note.
const oilOpen = { ...oil, voice: { seconds: 28 } };
// Words alone, which the shop has changed since: kept.
const sugarKept = {
  ...report,
  id: "rpt_details_wend_sucre",
  state: "decided",
  details_id: "sdt_alimentation_wend_sucre_1kg",
  variant: { id: "var_sucre_1kg", title: "Sucre en poudre Marque du Marché · 1 kg" },
  shop_note: "Sucre fin, bien sec.",
  shown: false,
  reason: "spam",
  received_at: "2026-12-02T09:50:00Z",
  decision: {
    outcome: "kept",
    reason: "La boutique décrit seulement son produit.",
    by: ben,
    decided_at: "2026-12-02T10:15:00Z",
  },
};

/** The shop's own photos, signed for the operator who reads the report: the tests' storage (./storage.ts). */
const signed = (size: "checked" | "small", n: number) =>
  `${STORAGE}/storage/v1/object/sign/monbro-private/${size}/upl_wend_riz_${String(n)}?token=web-${size}-${String(n)}`;
const own = (n: number) => ({
  id: `upl_wend_riz_${String(n)}`,
  url: signed("checked", n),
  small_url: signed("small", n),
  url_expires_at: "2026-12-02T11:00:00Z",
});
/** Each photo's small copy and its whole one. */
export const OWN_PHOTOS = [1, 2, 3].map((n) => ({ small: own(n).small_url, whole: own(n).url }));
// The rice's words, three photos and the recording (ADR-104).
const photosOpen = {
  ...riceOpen,
  photos: [own(1), own(2), own(3)],
  note: "Les photos montrent un autre riz.",
  reason: "other",
};
const photosHidden = {
  ...photosOpen,
  state: "decided",
  shown: false,
  hidden: true,
  decision: { ...riceHidden.decision, reason: "Les photos montrent un autre produit." },
};
// One photo alone, with no words and no recording.
const alone = { ...oil, photos: [own(1)] };

// What a shop says of itself, on its page: no product.
const shopOpen = {
  ...about,
  id: "rpt_details_awa_boutique",
  details_id: "sdt_maison_awa_boutique",
  branch: awaGounghin,
  shop_note: "Ouverts depuis 2015, face à la station-service.",
  voice: { seconds: 20 },
  reason: "spam",
  received_at: "2026-12-02T09:55:00Z",
};

/** Where the recording is heard, for ten minutes: the tests' storage (./storage.ts), answered by the spec. */
export const RECORDING = `${STORAGE}/storage/v1/object/sign/monbro-private/voice/upl_wend_voix_1?token=web-voice`;
const link = {
  url: RECORDING,
  url_expires_at: "2026-12-02T10:10:00Z",
  seconds: 14,
  server_time: READ,
};

export const DETAILS_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // The queue's first page, open reports, the oldest first, with a next page.
  "web-details-queue": { ...list, body: { items: [riceOpen, oilOpen], next_cursor: "page-2", server_time: READ } },
  // A product's, then what a shop says of itself.
  "web-details-with-shop": { ...list, body: { items: [oilOpen, shopOpen], server_time: READ } },
  // Every report, open and decided.
  "web-details-all": {
    ...list,
    body: { items: [riceHidden, oilOpen, sugarKept], server_time: "2026-12-02T10:20:00Z" },
  },
  // A page past the first whose reports were all decided since, then the first page.
  "web-details-page-emptied": {
    ...list,
    body: { items: [], server_time: READ },
    inTurn: [
      { items: [], server_time: READ },
      { items: [riceOpen, oilOpen], server_time: READ },
    ],
  },
  // A cursor the API no longer takes.
  "web-details-bad-cursor": {
    ...list,
    status: 422,
    body: error("INVALID_REQUEST", "La demande est incomplète ou mal formée.", "req_web_details_cursor", "cursor"),
  },
  "web-details-open": { ...read, body: riceOpen },
  "web-details-shop": { ...read, body: shopOpen },
  // The words, the photos and the recording; then a photo alone (ADR-104).
  "web-details-photos-queue": { ...list, body: { items: [photosOpen, alone], server_time: READ } },
  "web-details-photos-then-hidden": { ...read, body: photosHidden, inTurn: [photosOpen, photosHidden] },
  // An address the project's storage didn't sign.
  "web-details-photos-elsewhere": {
    ...read,
    body: {
      ...photosOpen,
      photos: [own(1), { ...own(2), url: "https://storage.example.invalid/own/2.jpg?token=web-whole-2" }],
    },
  },
  "web-details-photo-alone": { ...read, body: alone },
  // The report read again after a decision: open first, then as the decision left it.
  "web-details-open-then-hidden": { ...read, body: riceHidden, inTurn: [riceOpen, riceHidden] },
  "web-details-recorded": { ...read, body: oilOpen },
  "web-details-written-kept": { ...read, body: sugarKept },
  "web-details-forbidden": {
    ...read,
    status: 403,
    body: error("FORBIDDEN", "Ce compte n’a pas le droit de faire cette action.", "req_web_details_forbidden"),
  },
  "web-details-queue-forbidden": {
    ...list,
    status: 403,
    body: error("FORBIDDEN", "Ce compte n’a pas le droit de faire cette action.", "req_web_queue_forbidden"),
  },
  "web-details-missing": {
    ...read,
    status: 404,
    body: error("NOT_FOUND", "Cet élément est introuvable.", "req_web_details_missing"),
  },
  "web-details-recording": { ...hear, body: link },
  // An address with twelve seconds left: the page takes the player away before it stops working.
  "web-details-recording-soon": { ...hear, body: { ...link, url_expires_at: "2026-12-02T10:00:12Z" } },
  "web-details-recording-gone": {
    ...hear,
    status: 404,
    body: error("NOT_FOUND", "Cet élément est introuvable.", "req_web_recording_missing"),
  },
  "web-details-recording-forbidden": {
    ...hear,
    status: 403,
    body: error("FORBIDDEN", "Ce compte n’a pas le droit de faire cette action.", "req_web_recording_forbidden"),
  },
  // Another operator decided first, or decided another report of the same details.
  "web-details-already-decided": {
    ...decide,
    status: 409,
    body: error("STATE_CONFLICT", "Cette action n’est plus possible dans l’état actuel.", "req_web_details_state"),
  },
};
