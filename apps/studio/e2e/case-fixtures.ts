// S04 / Dossiers' answers for Studio's smoke tests that the contract's examples don't give
// (e2e/fixtures.ts says how the test front serves them, and e2e/geography.spec.ts checks each
// against the contract). The stories are the contract's own (packages/contracts
// src/fixtures/support.ts):
// - Debby's pickup problem C2XL-9PDF: on 3 December at 11:10, at Wend Électronique · Pissy's
//   counter, the television shown isn't the Écranor 43EX1 offered, so her reservation W4RT-6MHC is
//   held; her photo at 11:15; taken by Ben at 11:30, who writes to her and notes the shop's call;
//   resolved at 12:30 (the reservation cancelled, nothing paid); appealed at 13:00;
// - Ben's lost number, the recovery case R5JB-7TQS Studio opened on 3 December at 09:00, which its
//   buyer never reads;
// - a deletion request D9PL-2KXM taken by a teammate the API names no further, and an appeal on a
//   purchase, P7KC-4RNW, for the queue.
// The queue is read on 3 December at 11:30, and each case opened before it, as handoff 4's part 8
// dates them (docs/design/handoff-4/check.md, D4); the contract's examples keep their own.
// Accounts read by a random reference and the number's last two digits (T13); no budget (T8).
import type { WebFixture } from "./fixtures.ts";

// Who opened each case (`opened_by`): Studio, for the recoveries and the deletion request D9PL-2KXM
// (asked by telephone, e2e/support-fixtures.ts); the buyers, for the others.

const ben = { user_id: "usr_founder", display_name: "Ben" };
const teammate = { user_id: "usr_support_1" };
const QUEUE_READ = "2026-12-03T11:30:00Z";

const debbyAccount = { account_id: "acc_debby", reference: "A8HV-2NZE", phone_suffix: "02" };
const benAccount = { account_id: "acc_ben", reference: "B3KD-5RWU", phone_suffix: "01" };
const w2hnAccount = { account_id: "acc_w2hn", reference: "W2HN-6PLC", phone_suffix: "48" };
const m5qdAccount = { account_id: "acc_m5qd", reference: "M5QD-8XTA", phone_suffix: "37" };

const list = {
  operation: "listStudioSupportCases",
  method: "GET",
  path: "/v1/studio/support-cases",
  status: 200,
} as const;
const read = {
  operation: "getStudioSupportCase",
  method: "GET",
  path: "/v1/studio/support-cases/{case_id}",
  status: 200,
} as const;
const update = {
  operation: "updateStudioSupportCase",
  method: "POST",
  path: "/v1/studio/support-cases/{case_id}/actions",
  status: 201,
} as const;
const decide = {
  operation: "resolveStudioSupportCase",
  method: "POST",
  path: "/v1/studio/support-cases/{case_id}/resolution",
  status: 201,
} as const;

const error = (code: string, message: string, requestId: string, param?: string) => ({
  code,
  message,
  request_id: requestId,
  ...(param === undefined ? {} : { param }),
});

// The queue: the held case first, then the oldest open (the contract's order).
const debbySummary = {
  id: "cas_debby_a",
  reference: "C2XL-9PDF",
  kind: "pickup_problem",
  state: "in_review",
  account: debbyAccount,
  subject_title: "Écranor 43EX1 · 43 pouces",
  on_hold: true,
  opened_by: "buyer",
  assignee: ben,
  opened_at: "2026-12-03T11:10:00Z",
  updated_at: "2026-12-03T11:30:00Z",
};
const appealSummary = {
  id: "cas_m5qd_purchase",
  reference: "P7KC-4RNW",
  kind: "purchase_problem",
  state: "appealed",
  account: m5qdAccount,
  subject_title: "Télésahel 32TS · 32 pouces",
  on_hold: false,
  opened_by: "buyer",
  assignee: ben,
  opened_at: "2026-12-01T16:00:00Z",
  updated_at: "2026-12-03T10:20:00Z",
};
const deletionSummary = {
  id: "cas_w2hn_deletion",
  reference: "D9PL-2KXM",
  kind: "deletion_request",
  state: "in_review",
  account: w2hnAccount,
  on_hold: false,
  opened_by: "studio",
  assignee: teammate,
  opened_at: "2026-12-02T15:00:00Z",
  updated_at: "2026-12-02T15:20:00Z",
};
const recoverySummary = {
  id: "cas_ben_recovery",
  reference: "R5JB-7TQS",
  kind: "account_recovery",
  state: "open",
  account: benAccount,
  on_hold: false,
  opened_by: "studio",
  opened_at: "2026-12-03T09:00:00Z",
  updated_at: "2026-12-03T09:00:00Z",
};
const lastSummary = {
  id: "cas_k7mw_other",
  reference: "Q3VB-5HJE",
  kind: "other",
  state: "open",
  account: { account_id: "acc_k7mw", reference: "K7MW-3QAD", phone_suffix: "01" },
  on_hold: false,
  opened_by: "buyer",
  opened_at: "2026-12-03T11:20:00Z",
  updated_at: "2026-12-03T11:20:00Z",
};

// Debby's case as Studio reads it.
const OPENED = "2026-12-03T11:10:00Z";
const EVIDENCE = "2026-12-03T11:15:00Z";
const TAKEN = "2026-12-03T11:30:00Z";
const NOTED = "2026-12-03T11:45:00Z";
const RESOLVED = "2026-12-03T12:30:00Z";
const APPEALED = "2026-12-03T13:00:00Z";
const statement = "Le produit présenté ne correspond pas à l’offre. Je n’ai pas accepté la remise.";
const askedShop = "Nous avons demandé des précisions à la boutique. La remise reste suspendue pendant l’examen.";
const shopNote = "Boutique appelée : le modèle offert n’est plus en rayon.";
const addedNote = "Rappeler la boutique à 14 h pour la photo du rayon.";
const decided = "Le produit ne correspondait pas à l’offre : ta réservation est annulée et l’achat n’a pas été remis.";
const decisionReason = "Photo et déclaration concordantes ; la boutique confirme un autre modèle en rayon.";
const appealStatement = "Je souhaite que les différences avec l’offre soient réexaminées.";
const appealAnswer = "Nous avons réexaminé ton dossier : la décision est maintenue. Aucun paiement n’a été fait.";
const MESSAGED = "2026-12-03T11:50:00Z";
const ANSWERED = "2026-12-03T16:00:00Z";

const subject = {
  type: "reservation",
  id: "res_debby_a",
  reference: "W4RT-6MHC",
  title: "Écranor 43EX1 · 43 pouces",
  branch: {
    id: "br_wend_electronique_pissy",
    merchant_id: "mer_wend_electronique",
    name: "Wend Électronique",
    zone: { id: "zone_pissy", name: "Pissy" },
  },
  reservation_state: "reserved",
  purchase_state: "ready",
  total_xof: 160_000,
  amount_due_xof: 160_000,
  deadline: "2026-12-03T17:00:00Z",
};
const photo = (now: string) => ({
  id: "upl_case_debby_1",
  url: "https://storage.example.invalid/object/sign/private/cases/upl_case_debby_1?token=mock",
  url_expires_at: new Date(Date.parse(now) + 3_600_000).toISOString().replace(".000Z", "Z"),
});
const history = [
  { kind: "opened", at: OPENED, text: statement },
  { kind: "evidence_added", at: EVIDENCE, photos: 1 },
  { kind: "taken", at: TAKEN, by: ben },
  { kind: "support_message", at: TAKEN, text: askedShop, by: ben },
  { kind: "note", at: TAKEN, text: shopNote, by: ben },
];
const debbyHeld = {
  id: "cas_debby_a",
  reference: "C2XL-9PDF",
  kind: "pickup_problem",
  state: "in_review",
  account: debbyAccount,
  subject,
  statement,
  evidence: [photo(TAKEN)],
  on_hold: true,
  opened_by: "buyer",
  assignee: ben,
  history,
  version: 5,
  opened_at: OPENED,
  updated_at: TAKEN,
  server_time: TAKEN,
};
const debbyNoted = {
  ...debbyHeld,
  history: [...history, { kind: "note", at: NOTED, text: addedNote, by: ben }],
  evidence: [photo(NOTED)],
  version: 6,
  updated_at: NOTED,
  server_time: NOTED,
};
const debbyMessaged = {
  ...debbyNoted,
  history: [
    ...debbyNoted.history,
    { kind: "support_message", at: MESSAGED, text: "Pouvez-vous nous envoyer une photo de l’étiquette ?", by: ben },
  ],
  evidence: [photo(MESSAGED)],
  version: 7,
  updated_at: MESSAGED,
  server_time: MESSAGED,
};
const resolution = {
  outcome: "reservation_cancelled",
  message: decided,
  reason: decisionReason,
  by: ben,
  decided_at: RESOLVED,
  money: { paid_online_xof: 0, paid_at_counter_xof: 0, refund_due_xof: 0 },
};
const debbyResolved = {
  ...debbyHeld,
  state: "resolved",
  subject: { ...subject, reservation_state: "resolved", purchase_state: "cancelled", amount_due_xof: 0 },
  evidence: [photo(RESOLVED)],
  on_hold: false,
  history: [...history, { kind: "resolved", at: RESOLVED, text: decided, by: ben }],
  resolution,
  version: 6,
  updated_at: RESOLVED,
  server_time: RESOLVED,
};
const debbyAppealed = {
  ...debbyResolved,
  state: "appealed",
  evidence: [photo(APPEALED)],
  history: [...debbyResolved.history, { kind: "appealed", at: APPEALED, text: appealStatement }],
  appeal: { statement: appealStatement, sent_at: APPEALED },
  version: 7,
  updated_at: APPEALED,
  server_time: APPEALED,
};

const debbyAnswered = {
  ...debbyAppealed,
  state: "resolved",
  evidence: [photo(ANSWERED)],
  history: [...debbyAppealed.history, { kind: "appeal_answered", at: ANSWERED, text: appealAnswer, by: ben }],
  appeal: { statement: appealStatement, sent_at: APPEALED, answer: appealAnswer, answered_at: ANSWERED },
  version: 8,
  updated_at: ANSWERED,
  server_time: ANSWERED,
};

// Ben's recovery case, which Studio opened: its buyer never reads it.
const RECOVERY = "2026-12-03T09:00:00Z";
const RECOVERY_TAKEN = "2026-12-03T09:02:00Z";
const recoveryStatement = "Numéro déclaré perdu par téléphone ; le client demande à sécuriser son compte.";
const benRecovery = {
  id: "cas_ben_recovery",
  reference: "R5JB-7TQS",
  kind: "account_recovery",
  state: "open",
  account: benAccount,
  statement: recoveryStatement,
  evidence: [],
  on_hold: false,
  opened_by: "studio",
  history: [{ kind: "opened", at: RECOVERY, text: recoveryStatement, by: ben }],
  version: 1,
  opened_at: RECOVERY,
  updated_at: RECOVERY,
  server_time: RECOVERY,
};
const benTaken = {
  ...benRecovery,
  state: "in_review",
  assignee: ben,
  // The API names no operator for this step: Studio's page says someone at Mon Bro took it.
  history: [...benRecovery.history, { kind: "taken", at: RECOVERY_TAKEN }],
  version: 2,
  updated_at: RECOVERY_TAKEN,
  server_time: RECOVERY_TAKEN,
};

// The same case closed: its conclusion is the team's, never the buyer's.
const RECOVERY_CLOSED = "2026-12-03T09:30:00Z";
const recoveryConclusion = "Compte sécurisé : les anciens accès sont fermés.";
const benClosed = {
  ...benTaken,
  state: "resolved",
  history: [...benTaken.history, { kind: "resolved", at: RECOVERY_CLOSED, text: recoveryConclusion, by: ben }],
  resolution: {
    outcome: "closed",
    message: recoveryConclusion,
    reason: "Identité vérifiée par téléphone.",
    by: ben,
    decided_at: RECOVERY_CLOSED,
  },
  version: 3,
  updated_at: RECOVERY_CLOSED,
  server_time: RECOVERY_CLOSED,
};
// Debby's question about a reservation that expired, which no case holds.
const EXPIRED_ASKED = "2026-12-03T18:00:00Z";
const expiredStatement = "Je suis arrivée après la fermeture.";
const debbyExpired = {
  ...debbyHeld,
  kind: "other",
  state: "open",
  subject: { ...subject, reservation_state: "expired", purchase_state: "cancelled", amount_due_xof: 0 },
  statement: expiredStatement,
  evidence: [],
  on_hold: false,
  assignee: undefined,
  history: [{ kind: "opened", at: EXPIRED_ASKED, text: expiredStatement }],
  version: 1,
  opened_at: EXPIRED_ASKED,
  updated_at: EXPIRED_ASKED,
  server_time: EXPIRED_ASKED,
};

export const CASE_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // S04 / Dossiers: four cases, the held one first, and a second page.
  "web-cases-queue": {
    ...list,
    body: {
      items: [debbySummary, appealSummary, deletionSummary, recoverySummary],
      next_cursor: "page-2",
      server_time: QUEUE_READ,
    },
  },
  // The queue's last page.
  "web-cases-last": { ...list, body: { items: [lastSummary], server_time: QUEUE_READ } },
  // A page past the first whose cases were all handled since, then the first page.
  "web-cases-page-emptied": {
    ...list,
    body: { items: [], server_time: QUEUE_READ },
    inTurn: [
      { items: [], server_time: QUEUE_READ },
      { items: [recoverySummary], server_time: QUEUE_READ },
    ],
  },
  // A cursor the API no longer takes.
  "web-cases-bad-cursor": {
    ...list,
    status: 422,
    body: error("INVALID_REQUEST", "La demande est incomplète ou mal formée.", "req_web_cases_cursor", "cursor"),
  },
  // The queue filtered to appeals.
  "web-cases-appealed": { ...list, body: { items: [appealSummary], server_time: QUEUE_READ } },
  // Debby's held case, then, once a note is added, the case with it (version 6).
  "web-case-held": { ...read, body: debbyHeld, inTurn: [debbyHeld, debbyNoted] },
  // Debby's held case, read again after its resolution.
  "web-case-held-resolved": { ...read, body: debbyHeld, inTurn: [debbyHeld, debbyResolved] },
  // Debby's case, resolved; appealed, then its appeal answered.
  "web-case-resolved": { ...read, body: debbyResolved },
  "web-case-appealed": { ...read, body: debbyAppealed, inTurn: [debbyAppealed, debbyAnswered] },
  // Ben's recovery case, then taken.
  "web-case-recovery": { ...read, body: benRecovery, inTurn: [benRecovery, benTaken] },
  "web-case-recovery-closed": { ...read, body: benClosed },
  // A case about a reservation that expired.
  "web-case-expired": { ...read, body: debbyExpired },
  // A case another operator's access can't reach, or none: missing (T7).
  "web-case-missing": {
    ...read,
    status: 404,
    body: error("NOT_FOUND", "Cet élément est introuvable.", "req_web_case_missing"),
  },
  // The note added.
  "web-case-noted": { ...update, body: debbyNoted },
  // The message to Debby sent.
  "web-case-messaged": { ...update, body: debbyMessaged },
  // Ben's recovery case taken.
  "web-case-taken": { ...update, body: benTaken },
  // Someone else changed the case between the read and the press.
  "web-case-version-conflict": {
    ...update,
    status: 409,
    body: error(
      "VERSION_CONFLICT",
      "Ces informations ont été modifiées entre-temps. Recharger la page avant de réessayer.",
      "req_web_case_version",
    ),
  },
  // The case was taken meanwhile: taking it again isn't possible.
  "web-case-state-conflict": {
    ...update,
    status: 409,
    body: error("STATE_CONFLICT", "Cette action n’est plus possible dans l’état actuel.", "req_web_case_state"),
  },
  // The case gone between the read and the press, or no longer this operator's to reach (T7).
  "web-case-update-gone": {
    ...update,
    status: 404,
    body: error("NOT_FOUND", "Cet élément est introuvable.", "req_web_case_gone"),
  },
  // The case resolved: the reservation cancelled.
  "web-case-decided": { ...decide, body: debbyResolved },
  // The appeal answered: the resolution stands.
  "web-case-appeal-answered": { ...decide, body: debbyAnswered },
  // The hold was lifted meanwhile: the outcome no longer fits.
  "web-case-outcome-refused": {
    ...decide,
    status: 422,
    body: error("INVALID_REQUEST", "La demande est incomplète ou mal formée.", "req_web_case_outcome", "outcome"),
  },
  // Someone else changed the case between the decision's check and its confirmation.
  "web-case-decision-conflict": {
    ...decide,
    status: 409,
    body: error(
      "VERSION_CONFLICT",
      "Ces informations ont été modifiées entre-temps. Recharger la page avant de réessayer.",
      "req_web_case_decision_version",
    ),
  },
  // A decision the API refuses for the operator's roles, changed since the page's read (T6).
  "web-case-decision-forbidden": {
    ...decide,
    status: 403,
    body: error("FORBIDDEN", "Ce compte n’a pas le droit de faire cette action.", "req_web_case_forbidden"),
  },
};
