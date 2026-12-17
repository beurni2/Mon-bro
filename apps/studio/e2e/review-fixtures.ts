// S04 / Avis signalés' answers for Studio's smoke tests that the contract's examples don't give
// (e2e/fixtures.ts says how the test front serves them, and e2e/geography.spec.ts checks each
// against the contract). The story is the contract's own (packages/contracts
// src/fixtures/support.ts): on 2 December at 09:05, Maison Awa · Gounghin reports the review of a
// November purchase, rev_awa_b; Ben keeps it at 10:15. The queue adds two more of the same world:
// Wend Électronique · Pissy's report of a review that names a phone number, and Maison Awa's earlier
// report of an abusive review, hidden on 1 December. No buyer's name, purchase or price (FQ44).
import type { WebFixture } from "./fixtures.ts";

const ben = { user_id: "usr_founder", display_name: "Ben" };
const READ = "2026-12-02T10:00:00Z";
const REPORTED = "2026-12-02T09:05:00Z";
const DECIDED = "2026-12-02T10:15:00Z";

const list = {
  operation: "listStudioReviewReports",
  method: "GET",
  path: "/v1/studio/review-reports",
  status: 200,
} as const;
const read = {
  operation: "getStudioReviewReport",
  method: "GET",
  path: "/v1/studio/review-reports/{report_id}",
  status: 200,
} as const;
const decide = {
  operation: "decideStudioReviewReport",
  method: "POST",
  path: "/v1/studio/review-reports/{report_id}/decision",
  status: 201,
} as const;

const error = (code: string, message: string, requestId: string) => ({ code, message, request_id: requestId });

const maisonAwa = {
  id: "br_maison_awa_gounghin",
  merchant_id: "mer_maison_awa",
  name: "Maison Awa",
  zone: { id: "zone_gounghin", name: "Gounghin" },
};
const wendPissy = {
  id: "br_wend_electronique_pissy",
  merchant_id: "mer_wend_electronique",
  name: "Wend Électronique",
  zone: { id: "zone_pissy", name: "Pissy" },
};

// The contract's report (F07, F08).
const awaOpen = {
  id: "rpt_rev_awa_b",
  state: "open",
  review_id: "rev_awa_b",
  branch: maisonAwa,
  price_compliance: 5,
  accuracy: 5,
  availability: 4,
  service: 5,
  collection: 4,
  text: "Produit conforme, retrait bien organisé.",
  purchase_month: "2026-11",
  response: "Merci pour votre retour.",
  hidden: false,
  reason: "other",
  note: "Contenu contesté par la boutique.",
  received_at: REPORTED,
};
const keptReason = "L’avis décrit une expérience d’achat sans contenu interdit.";
const awaKept = {
  ...awaOpen,
  state: "decided",
  decision: { outcome: "kept", reason: keptReason, by: ben, decided_at: DECIDED },
};
const hiddenReason = "L’avis contient un numéro de téléphone.";
const awaHidden = {
  ...awaOpen,
  state: "decided",
  hidden: true,
  decision: { outcome: "hidden", reason: hiddenReason, by: ben, decided_at: DECIDED },
};
// A review its branch says gives contact details, with no response or note.
const wendOpen = {
  id: "rpt_rev_wend_c",
  state: "open",
  review_id: "rev_wend_c",
  branch: wendPissy,
  price_compliance: 2,
  accuracy: 3,
  availability: 3,
  service: 1,
  collection: 2,
  text: "Vendeur injoignable, appelez plutôt mon cousin.",
  purchase_month: "2026-10",
  hidden: false,
  reason: "contact_details",
  received_at: "2026-12-02T09:30:00Z",
};
// A review with ratings alone, reported as spam with no note.
const wendSpam = {
  id: "rpt_rev_wend_d",
  state: "open",
  review_id: "rev_wend_d",
  branch: wendPissy,
  price_compliance: 1,
  accuracy: 2,
  availability: 2,
  service: 1,
  collection: 1,
  purchase_month: "2026-10",
  hidden: false,
  reason: "spam",
  received_at: "2026-12-02T09:40:00Z",
};
const awaEarlierHidden = {
  id: "rpt_rev_awa_a",
  state: "decided",
  review_id: "rev_awa_a",
  branch: maisonAwa,
  price_compliance: 1,
  accuracy: 1,
  availability: 1,
  service: 1,
  collection: 1,
  purchase_month: "2026-10",
  hidden: true,
  reason: "abusive",
  note: "Insultes envers le vendeur.",
  received_at: "2026-12-01T08:00:00Z",
  decision: {
    outcome: "hidden",
    reason: "Propos injurieux envers le vendeur.",
    by: { user_id: "usr_support_1" },
    decided_at: "2026-12-01T09:00:00Z",
  },
};

export const REVIEW_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // The queue's first page, open reports, the oldest first, with a next page.
  "web-reviews-queue": {
    ...list,
    body: { items: [awaOpen, wendOpen], next_cursor: "page-2", server_time: READ },
  },
  "web-reviews-last": {
    ...list,
    body: {
      items: [wendSpam],
      server_time: READ,
    },
  },
  // Decided reports: kept, and hidden by a teammate the API names no further.
  "web-reviews-decided": {
    ...list,
    body: { items: [awaEarlierHidden, awaKept], server_time: READ },
  },
  // A cursor the API no longer takes.
  "web-reviews-bad-cursor": {
    ...list,
    status: 422,
    body: {
      ...error("INVALID_REQUEST", "La demande est incomplète ou mal formée.", "req_web_reviews_cursor"),
      param: "cursor",
    },
  },
  // One branch's reports, any state.
  "web-reviews-branch": {
    ...list,
    body: { items: [awaEarlierHidden, awaOpen], server_time: READ },
  },
  // The report read again after a decision: open first, then as the decision left it.
  "web-review-open-then-kept": { ...read, body: awaKept, inTurn: [awaOpen, awaKept] },
  "web-review-open-then-hidden": { ...read, body: awaHidden, inTurn: [awaOpen, awaHidden] },
  // Hidden: the decision, and "Avis masqué".
  "web-review-hidden": { ...read, body: awaHidden },
  // A review with no response, and a report with no note.
  "web-review-wend": { ...read, body: wendOpen },
  // A review with no text or response, and a report with no note.
  "web-review-wend-spam": { ...read, body: wendSpam },
  "web-review-decided-hidden": { ...decide, body: awaHidden },
  // Another operator decided first.
  "web-review-already-decided": {
    ...decide,
    status: 409,
    body: error("STATE_CONFLICT", "Cette action n’est plus possible dans l’état actuel.", "req_web_review_state"),
  },
  "web-review-decision-forbidden": {
    ...decide,
    status: 403,
    body: error("FORBIDDEN", "Ce compte n’a pas le droit de faire cette action.", "req_web_review_forbidden"),
  },
  // The report gone between the page's read and the decision.
  "web-review-decision-missing": {
    ...decide,
    status: 404,
    body: error("NOT_FOUND", "Cet élément est introuvable.", "req_web_review_decision_missing"),
  },
  "web-review-missing": {
    ...read,
    status: 404,
    body: error("NOT_FOUND", "Cet élément est introuvable.", "req_web_review_missing"),
  },
};
