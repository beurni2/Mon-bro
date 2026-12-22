// S04's answers for Studio's smoke tests that the contract's examples don't give (e2e/fixtures.ts
// says how the test front serves them, and e2e/geography.spec.ts checks each against the contract).
// The story is the contract's own (packages/contracts src/fixtures/support.ts): on 4 December at
// 09:00, Ben's number is reported lost; his account B3KD-5RWU has the recovery case R5JB-7TQS; it's
// opened at 09:05 for an hour and its two sessions revoked at 09:10. A second account found by the
// same digits, K7MW-3QAD, has no case yet: Studio opens N4TG-8BZE for it. A third, with a deletion
// request D9PL-2KXM. The queue's own story (case-fixtures.ts) is read a day earlier, on 3 December,
// with R5JB-7TQS opened that morning, as handoff 4's part 8 dates it: no page shows both. Accounts
// read by a random reference and the number's last two digits (T13).
import type { WebFixture } from "./fixtures.ts";

const ben = { user_id: "usr_founder", display_name: "Ben" };
const SEARCHED = "2026-12-04T08:58:00Z";
const OPENED = "2026-12-04T09:05:00Z";
const REVOKED = "2026-12-04T09:10:00Z";

const benRecovery = { id: "cas_ben_recovery", reference: "R5JB-7TQS", kind: "account_recovery", state: "open" };
const k7mwRecovery = { id: "cas_k7mw_recovery", reference: "N4TG-8BZE", kind: "account_recovery", state: "open" };
const deletionCase = { id: "cas_w2hn_deletion", reference: "D9PL-2KXM", kind: "deletion_request", state: "in_review" };

const benMatch = { account_id: "acc_ben", reference: "B3KD-5RWU", phone_suffix: "01", cases: [benRecovery] };
const k7mwMatch = { account_id: "acc_k7mw", reference: "K7MW-3QAD", phone_suffix: "01", cases: [] };

const search = {
  operation: "searchStudioAccounts",
  method: "POST",
  path: "/v1/studio/account-searches",
  status: 200,
} as const;
const caseCreation = {
  operation: "createStudioSupportCase",
  method: "POST",
  path: "/v1/studio/support-cases",
  status: 201,
} as const;
const access = {
  operation: "openStudioAccount",
  method: "POST",
  path: "/v1/studio/account-accesses",
  status: 201,
} as const;
const account = {
  operation: "getStudioAccount",
  method: "GET",
  path: "/v1/studio/account-accesses/{access_id}",
  status: 200,
} as const;
const revocation = {
  operation: "revokeStudioAccountSessions",
  method: "POST",
  path: "/v1/studio/account-accesses/{access_id}/session-revocations",
  status: 201,
} as const;
const request = {
  operation: "recordStudioAccountRequest",
  method: "POST",
  path: "/v1/studio/account-accesses/{access_id}/account-requests",
  status: 201,
} as const;

const refusal = (code: "STATE_CONFLICT" | "NOT_FOUND", message: string, requestId: string) => ({
  code,
  message,
  request_id: requestId,
});
const conflict = (requestId: string) =>
  refusal("STATE_CONFLICT", "Cette action n’est plus possible dans l’état actuel.", requestId);

const accessOf = (caseRef: typeof benRecovery, reason: string) => ({
  id: "acs_ben_1",
  case: caseRef,
  reason,
  opened_by: ben,
  opened_at: OPENED,
  expires_at: "2026-12-04T10:05:00Z",
});

const benView = (state: string, sessions: number, allowed: readonly string[], now: string) => ({
  access: accessOf(benRecovery, "Examiner la déclaration de numéro perdu."),
  account: {
    id: "acc_ben",
    reference: "B3KD-5RWU",
    phone_suffix: "01",
    state,
    zones: [
      { id: "zone_gounghin", name: "Gounghin" },
      { id: "zone_pissy", name: "Pissy" },
    ],
    active_sessions: sessions,
    created_at: "2026-11-20T10:00:00Z",
    cases: [benRecovery],
  },
  allowed_actions: allowed,
  server_time: now,
});

const ALL = ["revoke_sessions", "record_recovery", "record_deletion"] as const;
const benBefore = benView("active", 2, ALL, OPENED);
const benAfter = benView("active", 0, ALL, REVOKED);

const deletionView = {
  access: { ...accessOf(deletionCase, "Traiter la demande de suppression reçue par téléphone."), id: "acs_w2hn_1" },
  account: {
    id: "acc_w2hn",
    reference: "W2HN-6PLC",
    phone_suffix: "48",
    state: "active",
    zones: [{ id: "zone_patte_doie", name: "Patte d’Oie" }],
    active_sessions: 1,
    created_at: "2026-11-25T16:30:00Z",
    cases: [deletionCase],
  },
  allowed_actions: ALL,
  server_time: OPENED,
};

export const SUPPORT_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // F01: two accounts end with the same digits, Ben's with its recovery case, one with none.
  "web-accounts-two": {
    ...search,
    body: { items: [benMatch, k7mwMatch], more: false, server_time: SEARCHED },
  },
  // More accounts matched than shown: type more digits.
  "web-accounts-more": {
    ...search,
    body: { items: [benMatch], more: true, server_time: SEARCHED },
  },
  // A case on the operator's own account: refused, naming it, and nothing written (ADR-058).
  "web-case-own-account": {
    ...caseCreation,
    status: 403,
    body: {
      code: "FORBIDDEN",
      message: "Ce compte n’a pas le droit de faire cette action.",
      request_id: "req_web_case_own",
      param: "account_id",
    },
  },
  // The recovery case Studio opens for K7MW-3QAD.
  "web-case-k7mw": {
    ...caseCreation,
    body: {
      id: k7mwRecovery.id,
      reference: k7mwRecovery.reference,
      kind: "account_recovery",
      state: "open",
      account: { account_id: "acc_k7mw", reference: "K7MW-3QAD", phone_suffix: "01" },
      statement: "Numéro déclaré perdu par téléphone.",
      evidence: [],
      on_hold: false,
      opened_by: "studio",
      history: [{ kind: "opened", at: "2026-12-04T09:02:00Z", text: "Numéro déclaré perdu par téléphone.", by: ben }],
      version: 1,
      opened_at: "2026-12-04T09:02:00Z",
      updated_at: "2026-12-04T09:02:00Z",
      server_time: "2026-12-04T09:02:00Z",
    },
  },
  // Past the search's limit (20 in 10 minutes per operator): 2 min 05 s to wait.
  "web-accounts-throttled": {
    ...search,
    status: 429,
    body: {
      code: "RATE_LIMITED",
      message: "Trop de tentatives. Réessayer un peu plus tard.",
      request_id: "req_web_search_throttled",
      retry_after_seconds: 125,
    },
  },
  // The operator's own account, which no operator may open.
  "web-open-own-account": {
    ...access,
    status: 403,
    body: {
      code: "FORBIDDEN",
      message: "Ce compte n’a pas le droit de faire cette action.",
      request_id: "req_web_open_own",
      param: "account_id",
    },
  },
  // The case was resolved meanwhile.
  "web-open-resolved": { ...access, status: 409, body: conflict("req_web_open_resolved") },
  // F04: Ben's account opened by Ben, then, once its sessions are revoked, with none left.
  "web-account-ben": { ...account, body: benBefore, inTurn: [benBefore, benAfter] },
  // An account opened for a deletion request.
  "web-account-deletion": { ...account, body: deletionView },
  // The access ended: open it again, with a reason.
  "web-account-ended": { ...account, status: 409, body: conflict("req_web_account_ended") },
  // Another operator's access, or none: missing (T7).
  "web-account-missing": {
    ...account,
    status: 404,
    body: refusal("NOT_FOUND", "Cet élément est introuvable.", "req_web_account_missing"),
  },
  // The request already recorded, or the access ended, between the read and the press.
  "web-revoke-conflict": { ...revocation, status: 409, body: conflict("req_web_revoke_conflict") },
  // F06 for the deletion request: recorded, to be processed with Stage 8.
  "web-recorded-deletion": {
    ...request,
    body: {
      id: "act_w2hn_deletion",
      kind: "record_deletion",
      case: deletionCase,
      reason: "Demande confirmée par la personne au téléphone.",
      by: ben,
      at: "2026-12-04T09:15:00Z",
      state_before: "active",
      state_after: "deletion_requested",
      active_sessions_after: 1,
      server_time: "2026-12-04T09:15:00Z",
    },
  },
};
