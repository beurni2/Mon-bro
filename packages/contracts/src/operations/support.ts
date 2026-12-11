// Support cases, and Studio's support and moderation queues (spec §14, §17, §19, §20, §32; ux §19;
// B30, S04, S05; T7, T8, T9, T13, T14). Declared in Stage 2's contract slice, part 4
// (`docs/plans/stage-2-contract.md`), built in slice 8 (`docs/plans/stage-2-api.md` section 11).
// A buyer's case answers its buyer alone, and another's answers NOT_FOUND (T7). Every Studio call
// needs a Studio session and one of the roles it names; any other caller gets FORBIDDEN before
// anything is looked up (T7). No answer here carries a budget (T8), a whole phone number or a pickup
// code (T13).
import Type from "typebox";

import { id, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as s from "../schemas/support.ts";

const reportQuery = Type.Object({ state: opt(s.StudioReportState), ...pageQuery });

export const SUPPORT_OPERATIONS: Operation[] = [
  {
    id: "createSupportCase",
    method: "post",
    path: "/v1/support-cases",
    summary: "Open a support case",
    description:
      "For a signed-in buyer (B30; spec §17): a case about a reservation, a purchase or a request of their own, or their account, with the statement and evidence. A pickup_problem names a reservation still reserved and holds its purchase from that instant: no handover (PURCHASE_ON_HOLD) and the deadline waits until the case resolves (spec §14); a purchase_problem names a purchase handed over. Another kind of subject, or a subject in another state, answers INVALID_REQUEST naming `kind`; a subject with an open case, STATE_CONFLICT. A retry with the same key answers the case it opened.",
    idempotent: true,
    body: s.SupportCaseCreate,
    ok: { status: 201, json: s.SupportCase },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "listMySupportCases",
    method: "get",
    path: "/v1/me/support-cases",
    summary: "List my support cases",
    description: "The buyer's own cases (B30, Moi).",
    query: Type.Object({ state: opt(s.SupportCaseState), ...pageQuery }),
    ok: { status: 200, json: s.SupportCasePage },
  },
  {
    id: "getSupportCase",
    method: "get",
    path: "/v1/support-cases/{case_id}",
    summary: "Read a support case",
    description:
      "For its buyer (B30): the case with its evidence through URLs signed for them (T14), its history without Studio's internal notes, its resolution and appeal.",
    ok: { status: 200, json: s.SupportCase },
  },
  {
    id: "addSupportCaseMessage",
    method: "post",
    path: "/v1/support-cases/{case_id}/messages",
    summary: "Add to a support case",
    description:
      'For its buyer (B30 "Ajouter une précision", "Renvoyer cette photo"): a text, more evidence, or both, without opening another case. A resolved case answers STATE_CONFLICT: appeal it. A retry with the same key answers the case as it left it.',
    idempotent: true,
    body: s.SupportCaseMessageCreate,
    ok: { status: 201, json: s.SupportCase },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "appealSupportCase",
    method: "post",
    path: "/v1/support-cases/{case_id}/appeal",
    summary: "Contest a support case's resolution",
    description:
      "For its buyer, once (B30 / Recours; spec §17): the case reads appealed, its evidence kept, until Studio answers. A case not resolved, or already appealed, answers STATE_CONFLICT. An appeal changes nothing done: a reservation cancelled stays cancelled.",
    idempotent: true,
    versioned: true,
    body: s.SupportCaseAppeal,
    ok: { status: 201, json: s.SupportCase },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "searchStudioAccounts",
    method: "post",
    path: "/v1/studio/account-searches",
    summary: "Find a buyer's account",
    description:
      "S04 / Recherche masquée (T13): by the number's last digits or a reference, in this body, never in a path or a query string. The digits are never logged, kept or cached (`Cache-Control: no-store`), and the audit records who searched and when, never what. Answers masked accounts only. Changes nothing.",
    studioRoles: ["support", "admin"],
    body: s.StudioAccountSearch,
    ok: { status: 200, json: s.StudioAccountSearchResult },
  },
  {
    id: "createStudioSupportCase",
    method: "post",
    path: "/v1/studio/support-cases",
    summary: "Open a case for an account",
    description:
      "S04: a case for an account found, when the person asked another way: a lost or recycled number (spec §32), a deletion, another account matter. The case is what an access to the account is for. A retry with the same key answers the case it opened.",
    studioRoles: ["support", "admin"],
    idempotent: true,
    body: s.StudioSupportCaseCreate,
    ok: { status: 201, json: s.StudioSupportCase },
  },
  {
    id: "openStudioAccount",
    method: "post",
    path: "/v1/studio/account-accesses",
    summary: "Open an account for a case",
    description:
      "S04 / Motif d'accès (spec §19, §32; T13): opens an account for one of its cases, with the reason, audited with the operator and the time before anything is shown; the access lasts an hour and is the operator's own. A case not of that account answers INVALID_REQUEST naming `case_id`. Answers the account, still masked. A retry with the same key answers the access it opened.",
    studioRoles: ["support", "admin"],
    idempotent: true,
    body: s.StudioAccountAccessCreate,
    ok: { status: 201, json: s.StudioAccountView },
  },
  {
    id: "getStudioAccount",
    method: "get",
    path: "/v1/studio/account-accesses/{access_id}",
    summary: "Read an opened account",
    description:
      "S04 / Compte: the account through the operator's own access. Another operator's access answers NOT_FOUND; an access that ended, STATE_CONFLICT: open it again, with a reason.",
    studioRoles: ["support", "admin"],
    ok: { status: 200, json: s.StudioAccountView },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "revokeStudioAccountSessions",
    method: "post",
    path: "/v1/studio/account-accesses/{access_id}/session-revocations",
    summary: "Revoke an account's sessions",
    description:
      "S04 (spec §32: old sessions revoked on recovery): ends every session of the account opened, with the reason, recorded in its case; answers how many it ended. Moving the account to a new number comes with Stage 8, so whoever holds a recycled number can still sign in until then (a known limit). An access that ended answers STATE_CONFLICT. A retry with the same key answers the revocation it made.",
    studioRoles: ["support", "admin"],
    idempotent: true,
    body: s.StudioSessionRevocation,
    ok: { status: 201, json: s.StudioAccountAction },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "recordStudioAccountRequest",
    method: "post",
    path: "/v1/studio/account-accesses/{access_id}/account-requests",
    summary: "Record a recovery or deletion request",
    description:
      "S04 / Récupération ou suppression: records a recovery (a lost or recycled number, more proof needed before the payment history) or a deletion request on the account opened, with the reason, in its case. Stage 2 records both; spec §32's recovery and deletion come with Stage 8. An access that ended answers STATE_CONFLICT. A retry with the same key answers what it recorded.",
    studioRoles: ["support", "admin"],
    idempotent: true,
    body: s.StudioAccountRequestCreate,
    ok: { status: 201, json: s.StudioAccountAction },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "listStudioSupportCases",
    method: "get",
    path: "/v1/studio/support-cases",
    summary: "Review support cases",
    description: "S04's queue of cases, each with its account masked (T13). Finance's money cases come with Stage 4.",
    studioRoles: ["support", "admin"],
    query: Type.Object({ state: opt(s.SupportCaseState), kind: opt(s.SupportCaseKind), ...pageQuery }),
    ok: { status: 200, json: s.StudioSupportCasePage },
  },
  {
    id: "getStudioSupportCase",
    method: "get",
    path: "/v1/studio/support-cases/{case_id}",
    summary: "Read a support case",
    description:
      "S04: one case, its account masked, its subject's state and amounts, its evidence through URLs signed for this operator (T14) and audited, every step with who acted.",
    studioRoles: ["support", "admin"],
    ok: { status: 200, json: s.StudioSupportCase },
  },
  {
    id: "updateStudioSupportCase",
    method: "post",
    path: "/v1/studio/support-cases/{case_id}/actions",
    summary: "Act on a support case",
    description:
      "S04 (spec §17, §19): take a case, note it, write to the buyer, resolve it or answer its appeal, with `If-Match`. Resolving a held case releases its hold once: hold_lifted lets the handover go ahead (a new deadline when the old one passed), reservation_cancelled releases the reservation once (its units free, its code invalid; spec §14). A step the case's state doesn't allow answers STATE_CONFLICT. A retry with the same key answers the case as that step left it.",
    studioRoles: ["support", "admin"],
    idempotent: true,
    versioned: true,
    body: s.StudioSupportCaseAction,
    ok: { status: 201, json: s.StudioSupportCase },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "listStudioIntentReports",
    method: "get",
    path: "/v1/studio/intent-reports",
    summary: "Review reported requests",
    description: "S05 / Demandes (spec §19): reported requests, one row each, never a budget (T8).",
    studioRoles: ["support", "admin"],
    query: Type.Object({
      state: opt(s.StudioReportState),
      zone_id: opt(id("Requests reaching this zone.")),
      ...pageQuery,
    }),
    ok: { status: 200, json: s.StudioIntentReportPage },
  },
  {
    id: "getStudioIntent",
    method: "get",
    path: "/v1/studio/intents/{intent_id}",
    summary: "Read a reported request",
    description:
      "S05 / Demande: a request that was reported, without its budget (T8), the buyer by a masked reference, its reports, open offers, threads and reservations counted, and its decisions. A request no one reported answers NOT_FOUND: Studio reads requests only through their reports.",
    studioRoles: ["support", "admin"],
    ok: { status: 200, json: s.StudioIntent },
  },
  {
    id: "previewStudioIntentRemoval",
    method: "post",
    path: "/v1/studio/intent-removal-previews",
    summary: "Preview removing a request",
    description:
      "S05 (ux §19's review before deciding): what removing a reported request would do, its open offers by branch and the counts, owned by the operator who made it. A request no one reported answers NOT_FOUND; one already removed, STATE_CONFLICT. Changes nothing.",
    studioRoles: ["support", "admin"],
    body: s.StudioIntentRemovalPreviewRequest,
    ok: { status: 200, json: s.StudioIntentRemovalPreview },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "dismissStudioIntentReports",
    method: "post",
    path: "/v1/studio/intents/{intent_id}/report-dismissals",
    summary: "Dismiss a request's reports",
    description:
      "S05 / Décision enregistrée (spec §19): the request's open reports dismissed, with the reason; the request stays as it is. A request with no open report, or removed, answers STATE_CONFLICT. A retry with the same key answers the decision it made.",
    studioRoles: ["admin"],
    idempotent: true,
    body: s.StudioIntentDismissal,
    ok: { status: 201, json: s.StudioIntentDecision },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "removeStudioIntent",
    method: "post",
    path: "/v1/studio/intent-removals",
    summary: "Remove a reported request",
    description:
      "S05 / Décision enregistrée (spec §19): removes the request as previewed, with the reason, and decides its open reports. It leaves every branch's queue, its open offers are suspended (each reads ended for its branch, FQ69) and its threads read-only; its reservations and receipts stay, and its buyer keeps reading it. Answers the effect applied. A preview whose counts moved since, that expired, or whose request was removed meanwhile answers PREVIEW_STALE. A retry with the same key answers the removal it made.",
    studioRoles: ["admin"],
    idempotent: true,
    body: s.StudioIntentRemoval,
    ok: { status: 201, json: s.StudioIntentDecision },
    errors: ["PREVIEW_STALE"],
  },
  {
    id: "listStudioReviewReports",
    method: "get",
    path: "/v1/studio/review-reports",
    summary: "Review reported reviews",
    description: "S04 / Avis signalés (spec §19, §20): the reviews branches reported, never the buyer's name (FQ44).",
    studioRoles: ["support", "admin"],
    query: Type.Object({
      state: opt(s.StudioReportState),
      branch_id: opt(id("One branch's.")),
      ...pageQuery,
    }),
    ok: { status: 200, json: s.StudioReviewReportPage },
  },
  {
    id: "getStudioReviewReport",
    method: "get",
    path: "/v1/studio/review-reports/{report_id}",
    summary: "Read a reported review",
    description: "S04 / Avis signalé: the review, the branch's response, the report, and the decision once made.",
    studioRoles: ["support", "admin"],
    ok: { status: 200, json: s.StudioReviewReport },
  },
  {
    id: "decideStudioReviewReport",
    method: "post",
    path: "/v1/studio/review-reports/{report_id}/decision",
    summary: "Keep or hide a reported review",
    description:
      "S04 (spec §20): keep the review or hide it, with the reason. A hidden review leaves W03, B31 and the ratings' averages and stays recorded; the shop can't remove it itself. Appeals of the decision come with Stage 8. A report already decided answers STATE_CONFLICT. A retry with the same key answers the decision it made.",
    studioRoles: ["admin"],
    idempotent: true,
    body: s.StudioReportDecisionCreate,
    ok: { status: 201, json: s.StudioReviewReport },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "listStudioMessageReports",
    method: "get",
    path: "/v1/studio/message-reports",
    summary: "Review reported messages",
    description:
      "Accounts and support (spec §19): reported thread messages, each as its snapshot when reported, never the rest of the thread or a name.",
    studioRoles: ["support", "admin"],
    query: reportQuery,
    ok: { status: 200, json: s.StudioMessageReportPage },
  },
  {
    id: "decideStudioMessageReport",
    method: "post",
    path: "/v1/studio/message-reports/{report_id}/decision",
    summary: "Keep or hide a reported message",
    description:
      "Keep the message or hide it, with the reason (spec §19). A hidden message reads hidden, with no body, in its thread for both sides, and stays recorded. A report already decided answers STATE_CONFLICT. A retry with the same key answers the decision it made.",
    studioRoles: ["admin"],
    idempotent: true,
    body: s.StudioReportDecisionCreate,
    ok: { status: 201, json: s.StudioMessageReport },
    errors: ["STATE_CONFLICT"],
  },
];
