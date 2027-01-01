// Support cases, and Studio's support and moderation queues (spec §14, §17, §19, §20, §32; ux §19;
// B30, S04, S05; T7, T8, T9, T13, T14). Declared in Stage 2's contract slice, part 4
// (`docs/plans/stage-2-contract.md`), built in slice 8 (`docs/plans/stage-2-api.md` section 11).
// A buyer's case answers its buyer alone; another's, or one Studio opened for the account, answers
// NOT_FOUND (T7). Studio's support role takes, notes and writes; only an admin decides (FQ71). Every Studio call
// needs a Studio session and one of the roles it names; any other caller gets FORBIDDEN before
// anything is looked up (T7). No answer here carries a budget (T8), a whole phone number or a pickup
// code (T13).
import Type from "typebox";

import { id, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import { ShopRecordingLink } from "../schemas/shop-details.ts";
import * as s from "../schemas/support.ts";
import { UploadTicket } from "../schemas/uploads.ts";

const reportQuery = Type.Object({ state: opt(s.StudioReportState), ...pageQuery });

export const SUPPORT_OPERATIONS: Operation[] = [
  {
    id: "createSupportCase",
    method: "post",
    path: "/v1/support-cases",
    summary: "Open a support case",
    description:
      "For a signed-in buyer (B30; spec §17): a case about a reservation, a purchase, a request or a payment of their own, or their account, with the statement and evidence. In this order: a subject, a payment or an upload not the buyer's answers NOT_FOUND naming it (T7); a kind and a subject that don't go together (a pickup_problem without a reservation, a purchase_problem without a purchase, a deletion_request naming anything), INVALID_REQUEST naming `subject`, and a payment_problem without a `payment`, or a payment with another kind, naming `payment`; a photo not ready, MEDIA_NOT_READY; a reservation no longer reserved, a purchase not handed over, a problem the payment doesn't have now (its `problems`), or a subject or a payment that already has a case not resolved (open, in review or appealed), STATE_CONFLICT: add to that case instead, but for a problem with the shop, which opens beside a case about something else (FQ130); but a pickup_problem opens while no case holds the reservation, beside a case of another kind or a pickup problem under appeal (FQ90). A pickup_problem holds the purchase from that instant: no handover (PURCHASE_ON_HOLD) and the deadline waits until the case resolves (spec §14). A payment_problem about the shop holds the shop's money for that order, and nothing of the buyer's (spec §17; T42); when a plan made the purchase, it holds the handover too (T25). Once Mon Bro found the product supplied as agreed, on a report made since its pickup, another report of that sale is read and decided like any other, and holds nothing unless Mon Bro asks the shop about it (FQ145). About a reservation or a purchase a plan made, the case is a payment_problem on its `payment_id`, whose problems include « autre »: any other kind naming one answers INVALID_REQUEST naming `subject` (ADR-078). If the buyer cancels the reservation meanwhile, the hold ends with it and the case goes on, to resolve as closed. A retry with the same key answers the case it opened.",
    idempotent: true,
    body: s.SupportCaseCreate,
    ok: { status: 201, json: s.SupportCase },
    errors: ["STATE_CONFLICT", "MEDIA_NOT_READY"],
  },
  {
    id: "listMySupportCases",
    method: "get",
    path: "/v1/me/support-cases",
    summary: "List my support cases",
    description: "The cases the buyer opened (B30, Moi), never one Studio opened for the account.",
    query: Type.Object({ state: opt(s.SupportCaseState), ...pageQuery }),
    ok: { status: 200, json: s.SupportCasePage },
  },
  {
    id: "getSupportCase",
    method: "get",
    path: "/v1/support-cases/{case_id}",
    summary: "Read a support case",
    description:
      "For the buyer who opened it (B30): the case with its evidence through URLs signed for them (T14), its history without Studio's internal steps or who acted, its resolution and appeal. Another's case, or one Studio opened for the account, answers NOT_FOUND (T7).",
    ok: { status: 200, json: s.SupportCase },
  },
  {
    id: "addSupportCaseMessage",
    method: "post",
    path: "/v1/support-cases/{case_id}/messages",
    summary: "Add to a support case",
    description:
      'For the buyer who opened it (B30 "Ajouter une précision", "Renvoyer cette photo"): a text, more evidence, or both, without opening another case. An upload not theirs answers NOT_FOUND naming it; a photo not ready, MEDIA_NOT_READY; a resolved case, STATE_CONFLICT: appeal it. A retry with the same key answers the case as it left it.',
    idempotent: true,
    body: s.SupportCaseMessageCreate,
    ok: { status: 201, json: s.SupportCase },
    errors: ["STATE_CONFLICT", "MEDIA_NOT_READY"],
  },
  {
    id: "appealSupportCase",
    method: "post",
    path: "/v1/support-cases/{case_id}/appeal",
    summary: "Contest a support case's resolution",
    description:
      "For the buyer who opened it, once (B30 / Recours; spec §17): the case reads appealed, its evidence kept, until an admin answers. A case not resolved, or appealed before, answers STATE_CONFLICT; so does one while another goes on that it would have waited for to be opened (`createSupportCase`): add to that one; but once the product of a sale was found supplied as agreed, each decision about it may be contested whatever else goes on (FQ145). An appeal changes nothing done: a reservation cancelled stays cancelled, and the answer records any remedy agreed (FQ72). About a paid sale found supplied as agreed, before the shop is paid, it holds the money again and may turn the decision around (FQ128); but once the product was found so on a report made since its pickup, only the appeal against that decision holds it by itself (FQ145). A retry with the same key answers the appeal it sent.",
    idempotent: true,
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
      "S04 / Recherche masquée (T13): by the number's last digits or a reference, in this body, never in a path or a query string. The digits are never logged, kept or cached (`Cache-Control: no-store`), and the audit records who searched and when, never what. Answers masked accounts only. Changes nothing. An operator may search 20 times in 10 minutes, the window starting at the first search, so the digits can't be walked to a whole number; past that it answers RATE_LIMITED with `retry_after_seconds`, before anything is looked up.",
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
      "S04: a case for an account found, when the person asked another way: a lost or recycled number (spec §32), a deletion, another account matter. The case is what an access to the account is for, and Studio's alone: the account's buyer never lists or reads it. Never on the operator's own account, which they may never open (ADR-058): FORBIDDEN naming `account_id`, nothing written; a role's refusal names nothing. A retry with the same key answers the case it opened.",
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
      "S04 / Motif d'accès (spec §19, §32; T13): opens an account for one of its cases, with the reason, audited with the operator and the time before anything is shown; the access lasts an hour, or until its case is resolved (an appeal reopens the case, never the access), and is the operator's own (ADR-058). Never the operator's own account: FORBIDDEN naming `account_id`, where a role's refusal names nothing. A case not of that account answers INVALID_REQUEST naming `case_id`; a resolved case, STATE_CONFLICT. Answers the account, still masked. A retry with the same key answers the access it opened while that access lasts; once it ended, STATE_CONFLICT.",
    studioRoles: ["support", "admin"],
    idempotent: true,
    body: s.StudioAccountAccessCreate,
    ok: { status: 201, json: s.StudioAccountView },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "getStudioAccount",
    method: "get",
    path: "/v1/studio/account-accesses/{access_id}",
    summary: "Read an opened account",
    description:
      "S04 / Compte: the account through the operator's own access. Another operator's access answers NOT_FOUND; an access that ended (its hour past, or its case resolved since it opened, even if appealed after), STATE_CONFLICT: open it again, with a reason.",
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
      "S04 (spec §32: old sessions revoked on recovery): ends every app session of the account opened, with the reason, recorded in its case; answers how many of those could still be used (a refresh token neither spent nor expired). A session a sign-in opens while it runs may stay, counted in `active_sessions_after`. A Studio session of a staff member's account stays `ops`'s (ADR-058). Moving the account to a new number comes with Stage 8, so whoever holds a recycled number can still sign in until then (a known limit). An access that ended answers STATE_CONFLICT. A retry with the same key answers the revocation it made while the access lasts; once it ended, STATE_CONFLICT.",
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
      "S04 / Récupération ou suppression: records a recovery (a lost or recycled number, more proof needed before the payment history) or a deletion request on the account opened, with the reason, in its case. Stage 2 records both; spec §32's recovery and deletion come with Stage 8. An access that ended, or a request the account already has recorded, answers STATE_CONFLICT. A retry with the same key answers what it recorded while the access lasts; once it ended, STATE_CONFLICT.",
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
    description:
      "S04's queue of cases, a buyer's, a shop's and Studio's own, each with its account masked (T13): `state=appealed` gives those with an appeal that waits, a buyer's or a shop's. Finance reads the cases about money alone (`payment_problem`, `money_recovery`, `purchase_not_collected`, `purchase_not_supplied`, `shop_sale`, `shop_payout`), and another kind asked for gives it an empty list (FQ71).",
    studioRoles: ["support", "finance", "admin"],
    query: Type.Object({
      state: opt(s.SupportCaseState),
      kind: opt(s.StudioCaseKind),
      campaign_id: opt(
        id(
          "Those about a payment or a purchase of this Plan d’offre (S06). One that doesn't exist gives an empty page.",
        ),
      ),
      ...pageQuery,
    }),
    ok: { status: 200, json: s.StudioSupportCasePage },
  },
  {
    id: "getStudioSupportCase",
    method: "get",
    path: "/v1/studio/support-cases/{case_id}",
    summary: "Read a support case",
    description:
      "S04: one case, its account masked, its subject's state and amounts, its evidence through URLs signed for this operator (T14) and audited, every step with who acted. About a payment (S07): its money, and the shop's side with its answers and photos. A case that isn't about money answers NOT_FOUND to finance (FQ71).",
    studioRoles: ["support", "finance", "admin"],
    ok: { status: 200, json: s.StudioSupportCase },
  },
  {
    id: "updateStudioSupportCase",
    method: "post",
    path: "/v1/studio/support-cases/{case_id}/actions",
    summary: "Act on a support case",
    description:
      "S04 (spec §17, §19): take a case (open, or appealed), add an internal note (any state) or write to the buyer (not resolved for them, on a case the buyer opened), with `If-Match`. A step the case's state doesn't allow answers STATE_CONFLICT. Deciding it is `resolveStudioSupportCase`'s, an admin's. A case that isn't about money answers NOT_FOUND to finance (FQ71). A retry with the same key answers the case as that step left it.",
    studioRoles: ["support", "finance", "admin"],
    idempotent: true,
    versioned: true,
    body: s.StudioSupportCaseAction,
    ok: { status: 201, json: s.StudioSupportCase },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "resolveStudioSupportCase",
    method: "post",
    path: "/v1/studio/support-cases/{case_id}/resolution",
    summary: "Resolve a support case or answer its appeal",
    description:
      "S04 (spec §14, §17, §19; FQ71): an admin resolves an open or in-review case, or answers an appealed one, with `If-Match`, what the buyer reads and the internal reason: the reason alone for a purchase_not_supplied, which its buyer doesn't read, where `message` answers INVALID_REQUEST naming it. Resolving a held case releases its hold once, in the same transaction: hold_lifted lets the handover go ahead by a new deadline (FQ73); reservation_cancelled releases the reservation once (it reads `resolved`, its units free, its code invalid, its purchase cancelled; T23). A held case resolves only with one of those two, and a case holding nothing only with closed (INVALID_REQUEST naming `outcome`). A payment_problem about the shop isn't resolved here but decided, as previewed (`decideStudioCase`), whether it holds money or not, a money_recovery ends by itself, and a purchase_not_collected is decided or ends by itself: STATE_CONFLICT for the three. Answering an appeal here undoes nothing (FQ72), and answers STATE_CONFLICT while a decision to give back waits (`decision_waiting`). A decision the case's state doesn't allow answers STATE_CONFLICT. A retry with the same key answers the case as that decision left it.",
    studioRoles: ["admin"],
    idempotent: true,
    versioned: true,
    body: s.StudioSupportCaseDecision,
    ok: { status: 201, json: s.StudioSupportCase },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "writeToStudioCaseShop",
    method: "post",
    path: "/v1/studio/support-cases/{case_id}/shop-messages",
    summary: "Write to the shop about a case",
    description:
      "S07 (spec §17): a message to the shop, or a question it has two days to answer (FQ128), on any case with a shop's side (`shop`), a shop's own included, while `can_ask_shop` says so, else STATE_CONFLICT; and so for a question while a `decision_waiting`, which may apply before those two days. The shop reads it in its own case, and the buyer never does. About money to get back, the shop reads it in the case that decided it. On a sale reported again, whose case holds nothing (`holds_share` false), a question holds the money until it's decided, unless a payout has left with it (FQ145). A case of another kind answers NOT_FOUND to finance (FQ71). A retry with the same key answers the case as it left it.",
    studioRoles: ["support", "finance", "admin"],
    idempotent: true,
    versioned: true,
    body: s.StudioCaseShopWriting,
    ok: { status: 201, json: s.StudioSupportCase },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "promiseStudioCaseNews",
    method: "post",
    path: "/v1/studio/support-cases/{case_id}/next-news",
    summary: "Give the buyer a date for news",
    description:
      "S07 / « Prochaine nouvelle à l’acheteur le… » (spec §19): the date its buyer reads in their case, on a case they opened about a payment and not resolved for them, else STATE_CONFLICT; a case of another kind answers NOT_FOUND to finance (FQ71). A date outside the next 30 days answers INVALID_REQUEST naming `next_news_at`. A retry with the same key answers the case as it left it.",
    studioRoles: ["support", "finance", "admin"],
    idempotent: true,
    versioned: true,
    body: s.StudioCaseNews,
    ok: { status: 201, json: s.StudioSupportCase },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "addStudioCaseProofs",
    method: "post",
    path: "/v1/studio/support-cases/{case_id}/proofs",
    summary: "Attach proofs to a case",
    description:
      "S07 (spec §17): the partner's written answer, or another proof, with a note, on a case about money (`payment_problem`, `money_recovery`, `purchase_not_collected`, `purchase_not_supplied`, `shop_sale`, `shop_payout`), in any state. An upload that isn't the operator's own, or is on a case already, answers NOT_FOUND naming `proof_upload_ids`; one not ready, MEDIA_NOT_READY. A case of another kind answers STATE_CONFLICT, and NOT_FOUND to finance (FQ71). A retry with the same key answers the case as it left it.",
    studioRoles: ["support", "finance", "admin"],
    idempotent: true,
    versioned: true,
    body: s.StudioCaseProofs,
    ok: { status: 201, json: s.StudioSupportCase },
    errors: ["STATE_CONFLICT", "MEDIA_NOT_READY"],
  },
  {
    id: "previewStudioCaseDecision",
    method: "post",
    path: "/v1/studio/support-cases/{case_id}/decision-previews",
    summary: "Preview a decision about a shop's money",
    description:
      "S07 (FQ128): what each decision open now would move, in the server's sums, owned by the administrator who made it, for 10 minutes. given_back is there only once the shop has answered the last question asked, or had its two days; asked before a decision that it hadn't answered, it's asked again. A case about neither one of the four problems with a shop nor a purchase nobody collected, or with nothing left to decide, a decision that waits included, answers STATE_CONFLICT. Changes nothing.",
    studioRoles: ["admin"],
    ok: { status: 200, json: s.StudioCaseDecisionPreview },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "decideStudioCase",
    method: "post",
    path: "/v1/studio/support-cases/{case_id}/decision",
    summary: "Decide a case about a shop's money",
    description:
      "S07 (spec §17; FQ71, FQ128), an administrator's, as previewed, with what each side reads and the internal reason, in one transaction. A purchase_not_collected is decided one way alone, given_back, without `message`, since its buyer reads no case. supplied_as_agreed: this case no longer holds the shop's money; the pickup, 48 hours from now and any other reason still do (FQ125); one that held nothing changes nothing of it, and those hours don't count again (FQ145). given_back, once the shop has answered the last question asked or had its two days, else STATE_CONFLICT: what's left of the buyer's payment is owed back, and leaves at once if the shop's share is still at the partner; if the shop was already paid, what it owes is recorded, and nothing is sent back before that money is. For a sale handed over, `product` says what became of it: without it, INVALID_REQUEST naming it. The case resolves; but given_back that `waits_for_payout` leaves it as it was, with `decision_waiting`, unread by the buyer and the shop, until the partner's word, or until the difference about that payout is settled (S12). On a buyer's appeal against supplied_as_agreed, only given_back: it answers the appeal, and its resolution takes the first one's place, which stays in the history. A preview that isn't the operator's own answers NOT_FOUND naming `preview_id`; one that expired, was used, or whose sums, `waits_for_payout` or `still_held_by` moved since, PREVIEW_STALE; a case with nothing left to decide, STATE_CONFLICT. A retry with the same key answers the case as that decision left it, and gives nothing back twice (T41).",
    studioRoles: ["admin"],
    idempotent: true,
    versioned: true,
    body: s.StudioCaseDecision,
    ok: { status: 201, json: s.StudioSupportCase },
    errors: ["STATE_CONFLICT", "PREVIEW_STALE"],
  },
  {
    id: "answerStudioShopAppeal",
    method: "post",
    path: "/v1/studio/support-cases/{case_id}/shop-appeal-answers",
    summary: "Answer a shop's appeal",
    description:
      "S07 (spec §17; FQ71, FQ128): an administrator's answer to the shop that contested a decision. It moves no money, and the case goes back to the state it had before the appeal. A case whose shop has no appeal waiting answers STATE_CONFLICT. A retry with the same key answers the case as it left it.",
    studioRoles: ["admin"],
    idempotent: true,
    versioned: true,
    body: s.StudioShopAppealAnswer,
    ok: { status: 201, json: s.StudioSupportCase },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "createStudioProofUpload",
    method: "post",
    path: "/v1/studio/proof-uploads",
    summary: "Upload a proof",
    description:
      "A signed URL for one private file of Studio's: a photo or a PDF to attach to a case (S07), or to a difference with the partner's statement (S12), such as the partner's written answer. The worker checks it and strips a photo's metadata; a PDF is kept byte for byte (FQ37). Never public, never the buyer's or the shop's, and read only through short-lived links (T14). One that nothing attached is removed as `getUpload` says (FQ40). A replay with the same key signs a fresh URL for the same upload while its file hasn't arrived; once it has, or after a day, STATE_CONFLICT.",
    studioRoles: ["support", "finance", "admin"],
    idempotent: true,
    body: s.StudioProofUploadCreate,
    ok: { status: 201, json: UploadTicket },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "getStudioProofUpload",
    method: "get",
    path: "/v1/studio/proof-uploads/{upload_id}",
    summary: "Read a proof's upload",
    description:
      "Whether a proof can be attached yet, for the operator who uploaded it. Another's answers NOT_FOUND (T7).",
    studioRoles: ["support", "finance", "admin"],
    ok: { status: 200, json: s.StudioProofUpload },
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
      "S05 / Demande: a request that was reported, without its budget (T8), the buyer by a masked reference, its reports, its offers by branch with their totals, its threads and reservations counted, and its decisions. A request no one reported answers NOT_FOUND: Studio reads requests only through their reports.",
    studioRoles: ["support", "admin"],
    ok: { status: 200, json: s.StudioIntent },
  },
  {
    id: "previewStudioIntentRemoval",
    method: "post",
    path: "/v1/studio/intent-removal-previews",
    summary: "Preview removing a request",
    description:
      "S05 (ux §19's review before deciding): what removing a reported request would do, its open offers by branch and the counts, owned by the operator who made it, for 10 minutes. A request no one reported answers NOT_FOUND; one already removed, closed by its buyer or fulfilled, STATE_CONFLICT. Changes nothing.",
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
      "S05 / Décision enregistrée (spec §19): the request's open reports, named as the operator read them, dismissed with the reason; the request stays as it is. A request no one reported answers NOT_FOUND; one removed, with no open report, or whose open reports aren't exactly those named (one came since, or one named was decided), STATE_CONFLICT. Past 50 open reports, the 50 oldest are named, and the rest dismissed in turn. A retry with the same key answers the decision it made.",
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
      "S05 / Décision enregistrée (spec §19): removes the request as previewed, with the reason, and decides every report open on it. It leaves every branch's queue (a branch that offered reads its lead ended, as whatever ended it, FQ69), its open offers are suspended (each reads ended for its branch) and its threads read-only; its reservations and receipts stay, and its buyer keeps reading it as removed by Mon Bro (FQ74). Answers the effect applied. A preview that isn't the operator's own answers NOT_FOUND naming preview_id; one whose counts or offers moved since, that expired, or whose request was removed, closed or fulfilled meanwhile, PREVIEW_STALE. A retry with the same key answers the removal it made.",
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
      "S04 (spec §20): keep the review or hide it, with the reason. A hidden review leaves W03, B31 and the ratings' averages and stays recorded; its author still reads it, marked hidden; its branch reads it marked hidden without its text (FQ91), and can't report it again; the shop can't remove it itself. Appeals of the decision come with Stage 8. A report already decided answers STATE_CONFLICT. A retry with the same key answers the decision it made.",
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
    id: "getStudioMessageReport",
    method: "get",
    path: "/v1/studio/message-reports/{report_id}",
    summary: "Read a reported message",
    description:
      "S04 / Message signalé (spec §19): the report as the queue lists it, the message's snapshot and the decision once made, so a decision has a page of its own to read again after a STATE_CONFLICT. A report no one made answers NOT_FOUND.",
    studioRoles: ["support", "admin"],
    ok: { status: 200, json: s.StudioMessageReport },
  },
  {
    id: "decideStudioMessageReport",
    method: "post",
    path: "/v1/studio/message-reports/{report_id}/decision",
    summary: "Keep or hide a reported message",
    description:
      "Keep the message or hide it, with the reason (spec §19). Studio decides the message: every report of it not decided yet is decided with this one, the same way. A hidden message reads hidden, with no body, in its thread for both sides, a retry of its send included, and stays recorded for Studio; it takes no new report. A report already decided answers STATE_CONFLICT. A retry with the same key answers the decision it made.",
    studioRoles: ["admin"],
    idempotent: true,
    body: s.StudioReportDecisionCreate,
    ok: { status: 201, json: s.StudioMessageReport },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "listStudioDetailsReports",
    method: "get",
    path: "/v1/studio/details-reports",
    summary: "Review reported shop details",
    description:
      "S04 (ADR-092; spec §19): the reports of what shops say in their own words, of a product or of themselves on their page (ADR-099), a note, a recording or their own photos of it (ADR-104), each as it was when reported.",
    studioRoles: ["support", "admin"],
    query: reportQuery,
    ok: { status: 200, json: s.StudioDetailsReportPage },
  },
  {
    id: "getStudioDetailsReport",
    method: "get",
    path: "/v1/studio/details-reports/{report_id}",
    summary: "Read a report of a shop's details",
    description:
      "The report as its list has it, and the decision once made, so a decision has a page of its own to read again after a STATE_CONFLICT. A report no one made answers NOT_FOUND.",
    studioRoles: ["support", "admin"],
    ok: { status: 200, json: s.StudioDetailsReport },
  },
  {
    id: "getStudioDetailsRecording",
    method: "get",
    path: "/v1/studio/details-reports/{report_id}/recording",
    summary: "Hear a reported recording",
    description:
      "The address of the reported details' recording, signed for this operator when they press it, for ten minutes at most, kept in memory only (T14), hidden details' included. Without a recording, NOT_FOUND.",
    studioRoles: ["support", "admin"],
    ok: { status: 200, json: ShopRecordingLink },
  },
  {
    id: "decideStudioDetailsReport",
    method: "post",
    path: "/v1/studio/details-reports/{report_id}/decision",
    summary: "Keep or hide a shop's details",
    description:
      "Keep the details or hide them, the note, the recording and the photos together, with the reason (ADR-092, ADR-104; spec §19). Every report not decided yet of what this decides is decided with it, the same way. Hidden, no buyer finds them any more, beside the shop's price or on an offer already sent (a recording's address given before stops within ten minutes; the photos' public copies are removed); nor any other details of that product at that branch with the same recording, one of the same photos, or the same note, word for word, so a change made since the report doesn't keep them there. That recording and those photos can't be saved again. The shop reads that they were taken off, may write, record or add others, and its price and its offers stay as they are; the product's version moves, so a page opened before reads it again rather than save over it. What a shop says of itself (ADR-099) is hidden the same way: from its page, with any other of its own that has the same recording or the same note, never its products'; and the branch's version moves. A report already decided answers STATE_CONFLICT. A retry with the same key answers the decision it made.",
    studioRoles: ["admin"],
    idempotent: true,
    body: s.StudioReportDecisionCreate,
    ok: { status: 201, json: s.StudioDetailsReport },
    errors: ["STATE_CONFLICT"],
  },
];
