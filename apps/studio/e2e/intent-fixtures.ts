// S05's reported requests: answers for Studio's smoke tests that the contract's examples don't give
// (e2e/fixtures.ts says how the test front serves them, and e2e/geography.spec.ts checks each against
// the contract). The story is the contract's own (packages/contracts src/fixtures/support.ts): on
// 2 December at 09:05, Wend Électronique · Pissy reports the request int_tv43_r, a Smart TV 43 pouces
// that Maison Awa · Gounghin offered for 135 000 F CFA; Ben removes it at 10:15. The queue adds
// another request of the same world, reported three times for two reasons, and here the buyer's
// request carries a reference photo, a preference and a second open report. A request carries no
// phone and Studio never reads its budget (T8); the merchants' and zones' ids are planted to show
// they never reach a page.
import type { WebFixture } from "./fixtures.ts";

const ben = { user_id: "usr_founder", display_name: "Ben" };
const READ = "2026-12-02T10:00:00Z";
const REPORTED = "2026-12-02T09:05:00Z";
const DECIDED = "2026-12-02T10:15:00Z";

const list = {
  operation: "listStudioIntentReports",
  method: "GET",
  path: "/v1/studio/intent-reports",
  status: 200,
} as const;
const read = {
  operation: "getStudioIntent",
  method: "GET",
  path: "/v1/studio/intents/{intent_id}",
  status: 200,
} as const;
const preview = {
  operation: "previewStudioIntentRemoval",
  method: "POST",
  path: "/v1/studio/intent-removal-previews",
  status: 200,
} as const;
const remove = {
  operation: "removeStudioIntent",
  method: "POST",
  path: "/v1/studio/intent-removals",
  status: 201,
} as const;
const dismiss = {
  operation: "dismissStudioIntentReports",
  method: "POST",
  path: "/v1/studio/intents/{intent_id}/report-dismissals",
  status: 201,
} as const;

const error = (code: string, message: string, requestId: string, param?: string) => ({
  code,
  message,
  request_id: requestId,
  ...(param === undefined ? {} : { param }),
});
const STATE = "Cette action n’est plus possible dans l’état actuel.";

const gounghin = { id: "zone_gounghin", name: "Gounghin" };
const pissy = { id: "zone_pissy", name: "Pissy" };
const patteDoie = { id: "zone_patte_doie", name: "Patte d’Oie" };
const maisonAwa = { id: "br_maison_awa_gounghin", merchant_id: "mer_maison_awa", name: "Maison Awa", zone: gounghin };
const wendPissy = {
  id: "br_wend_electronique_pissy",
  merchant_id: "mer_wend_electronique",
  name: "Wend Électronique",
  zone: pissy,
};
const boutiqueAwaPissy = {
  id: "br_boutique_awa_pissy",
  merchant_id: "mer_maison_awa",
  name: "Boutique Awa",
  zone: pissy,
};

const storage = "https://storage.example.invalid/object/public/monbro-public/catalog";
const imageTv43 = {
  id: "img_tv_43_representative",
  kind: "representative",
  alt_text: "Téléviseur de 43 pouces, vu de face",
  sizes: [160, 320, 640, 1200].map((width) => ({
    width,
    url: `${storage}/img_tv_43_representative/1/${String(width)}.jpg`,
  })),
};

// The queue: the contract's request, and another reported three times for two reasons.
const tv43Summary = {
  intent_id: "int_tv43_r",
  title: "Smart TV 43 pouces",
  condition: "new",
  quantity: 1,
  buyer: "A8HV-2NZE",
  reasons: ["other"],
  reports: 1,
  state: "open",
  first_reported_at: REPORTED,
};
const fridgeSummary = {
  intent_id: "int_frigo_k",
  title: "Réfrigérateur 200 litres",
  condition: "either",
  quantity: 2,
  buyer: "K3PD-7QWX",
  reasons: ["contact_details", "spam"],
  reports: 3,
  state: "open",
  first_reported_at: "2026-12-02T09:40:00Z",
};

const offerAwa = { id: "off_tv43_r_awa", branch: maisonAwa, state: "sent", total_xof: 135_000 };
const reportWend = {
  id: "rpt_int_tv43_r",
  state: "open",
  branch: wendPissy,
  reason: "other",
  // A word longer than a phone is wide breaks (T51).
  note: "La description promet un modèle qui n’existe pas au catalogue. Nonnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn",
  received_at: REPORTED,
};
const reportBoutiqueAwa = {
  id: "rpt_int_tv43_s",
  state: "open",
  branch: boutiqueAwaPissy,
  reason: "contact_details",
  received_at: "2026-12-02T09:30:00Z",
};
const reason = "Signalement reçu. La description promet un produit absent du catalogue.";
const effect = { offers_suspended: 1, threads_read_only: 1, reservations_kept: 0 };
const removal = {
  id: "dec_int_tv43_r",
  intent_id: "int_tv43_r",
  outcome: "removed",
  reason,
  by: ben,
  decided_at: DECIDED,
  reports_decided: 2,
  applied: effect,
  suspended_offers: [{ ...offerAwa, state: "ended" }],
};
const dismissal = {
  id: "dec_int_tv43_d",
  intent_id: "int_tv43_r",
  outcome: "dismissed",
  reason: "La demande décrit bien un produit du catalogue.",
  by: ben,
  decided_at: DECIDED,
  reports_decided: 2,
};

/** The request as Studio reads it: no budget, the buyer by a masked reference (T8, T13). */
const tv43 = {
  id: "int_tv43_r",
  state: "active",
  buyer: "A8HV-2NZE",
  product: {
    kind: "family",
    entry_id: "prd_smart_tv_43",
    version: 2,
    title: "Smart TV 43 pouces",
    image: imageTv43,
    archived: false,
  },
  requirements: [
    {
      type: "number",
      key: "ecran_pouces",
      label: "Écran",
      display: "43 pouces",
      value: 43,
      importance: "required",
      source: "explicit",
      comparison: "equal",
    },
    {
      type: "boolean",
      key: "wifi",
      label: "Wi-Fi",
      display: "Oui",
      value: true,
      importance: "required",
      source: "explicit",
    },
    {
      type: "choice",
      key: "resolution",
      label: "Résolution",
      display: "Full HD",
      value: "full_hd",
      importance: "preferred",
      source: "explicit",
    },
  ],
  condition: "new",
  quantity: 1,
  zones: [gounghin, pissy, patteDoie],
  description: "Le modèle 43 pouces de la marque Écranor, garanti cinq ans.",
  accepts_alternatives: false,
  warranty: "required",
  photos: [
    {
      id: "upl_int_tv43_ref_1",
      url: "https://storage.example.invalid/object/sign/monbro-private/int_tv43_r/ref-1.jpg?token=signed",
      url_expires_at: "2026-12-02T11:00:00Z",
    },
  ],
  reports: [reportBoutiqueAwa, reportWend],
  offers: [offerAwa],
  threads: 1,
  reservations: 0,
  decisions: [] as unknown[],
  expires_at: "2026-12-09T10:00:00Z",
  created_at: "2026-12-02T08:00:00Z",
  server_time: READ,
};
/** A request for a product the catalog doesn't know, in the buyer's own words (ADR-094): nothing else of it. */
const wallMount = {
  ...tv43,
  id: "int_support_tele",
  product: { kind: "wanted", title: "Support mural pour télé 43 pouces", archived: false },
  requirements: [],
  description: "Pour un mur en ciment, avec les vis.",
  photos: [],
  offers: [],
  threads: 0,
};
const tv43Removed = {
  ...tv43,
  state: "removed",
  reports: [
    { ...reportBoutiqueAwa, state: "decided" },
    { ...reportWend, state: "decided" },
  ],
  offers: [{ ...offerAwa, state: "ended" }],
  decisions: [removal],
  server_time: DECIDED,
};
const tv43Dismissed = {
  ...tv43,
  reports: [
    { ...reportBoutiqueAwa, state: "decided" },
    { ...reportWend, state: "decided" },
  ],
  decisions: [dismissal],
  server_time: DECIDED,
};

const previewBody = (serverTime: string, expiresAt: string) => ({
  preview_id: "prv_int_tv43_r",
  intent_id: "int_tv43_r",
  buyer: "A8HV-2NZE",
  offers: [offerAwa],
  effect,
  expires_at: expiresAt,
  server_time: serverTime,
});

export const INTENT_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // The queue's first page, open requests, the oldest first, with a next page.
  "web-intents-queue": {
    ...list,
    body: { items: [tv43Summary, fridgeSummary], next_cursor: "page-2", server_time: READ },
  },
  // Decided requests, one without its outcome.
  "web-intents-decided": {
    ...list,
    body: {
      items: [
        { ...tv43Summary, state: "decided", outcome: "removed" },
        { ...fridgeSummary, state: "decided" },
      ],
      server_time: DECIDED,
    },
  },
  // A cursor the API no longer takes.
  "web-intents-bad-cursor": {
    ...list,
    status: 422,
    body: error("INVALID_REQUEST", "La demande est incomplète ou mal formée.", "req_web_intents_cursor", "cursor"),
  },
  // The request with a reference photo, a preference and two open reports; read again after a
  // decision: as the removal or the dismissal left it.
  "web-intent": { ...read, body: tv43 },
  "web-intent-in-words": { ...read, body: wallMount },
  "web-intent-then-removed": { ...read, body: tv43Removed, inTurn: [tv43, tv43Removed] },
  "web-intent-then-dismissed": { ...read, body: tv43Dismissed, inTurn: [tv43, tv43Dismissed] },
  "web-intent-removed": { ...read, body: tv43Removed },
  // Closed by its buyer, its reports decided: nothing to decide.
  "web-intent-closed": {
    ...read,
    body: { ...tv43Dismissed, state: "closed", decisions: [{ ...dismissal, by: { user_id: "usr_founder" } }] },
  },
  // A removal's preview for ten minutes, and one with five seconds left.
  "web-intent-preview": { ...preview, body: previewBody("2026-12-02T10:10:00Z", "2026-12-02T10:20:00Z") },
  "web-intent-preview-reserved": {
    ...preview,
    body: {
      ...previewBody("2026-12-02T10:10:00Z", "2026-12-02T10:20:00Z"),
      effect: { ...effect, reservations_kept: 1 },
    },
  },
  "web-intent-preview-short": { ...preview, body: previewBody("2026-12-02T10:10:00Z", "2026-12-02T10:10:05Z") },
  // Removed, closed or fulfilled meanwhile.
  "web-intent-preview-conflict": {
    ...preview,
    status: 409,
    body: error("STATE_CONFLICT", STATE, "req_web_intent_preview_state"),
  },
  "web-intent-removed-now": { ...remove, body: removal },
  "web-intent-removal-stale": {
    ...remove,
    status: 409,
    body: error(
      "PREVIEW_STALE",
      "Cet aperçu n’est plus à jour. Refaire l’aperçu avant d’appliquer.",
      "req_web_intent_stale",
    ),
  },
  "web-intent-dismissed-now": { ...dismiss, body: dismissal },
  // A report came since, or one named was decided.
  "web-intent-dismissal-conflict": {
    ...dismiss,
    status: 409,
    body: error("STATE_CONFLICT", STATE, "req_web_intent_dismissal_state"),
  },
  "web-intent-dismissal-forbidden": {
    ...dismiss,
    status: 403,
    body: error("FORBIDDEN", "Ce compte n’a pas le droit de faire cette action.", "req_web_intent_forbidden"),
  },
  "web-intent-dismissal-missing": {
    ...dismiss,
    status: 404,
    body: error("NOT_FOUND", "Cet élément est introuvable.", "req_web_intent_gone"),
  },
  "web-intent-removal-forbidden": {
    ...remove,
    status: 403,
    body: error("FORBIDDEN", "Ce compte n’a pas le droit de faire cette action.", "req_web_removal_forbidden"),
  },
  "web-intent-missing": {
    ...read,
    status: 404,
    body: error("NOT_FOUND", "Cet élément est introuvable.", "req_web_intent_missing"),
  },
};
