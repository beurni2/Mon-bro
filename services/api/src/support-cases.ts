// Support cases, slice 8's part 1 (the contract's createSupportCase, listMySupportCases, getSupportCase,
// addSupportCaseMessage and appealSupportCase; B30; spec §14, §17; FQ72, FQ73; ADR-057; T7, T8, T9, T13,
// T14, T24, T46, T54; docs/plans/stage-2-support.md section 2), and the reads Studio's side shares
// (./studio-support.ts).
//
// A buyer opens a case about a reservation, a purchase or a request of their own, or their account, with
// a statement and up to five photos of their own; adds to it while it isn't resolved; and appeals its
// resolution once. A pickup problem holds its reservation from the moment it's opened: the reservation
// reads `on_hold`, its request stays reserved with no end, the lapse waits and the counter refuses the
// handover (PURCHASE_ON_HOLD), until an admin resolves the case (./studio-support.ts). A case is its
// buyer's alone (`decide`'s `case.own`), and one Studio opened for the account is Studio's alone (T7).
// The buyer's history leaves out Studio's internal steps and who acted (T9).
//
// A case about a payment (B28; T34, T42; docs/plans/stage-4-disputes.md) says what's wrong with it, among what may be
// reported of it now (`problemsOf`). About the shop, it opens the shop's side too (./shop-side.ts), which
// holds that sale's money, unless it reports again one already found supplied as agreed (FQ145): the buyer reads neither.
// Decided for the shop (./studio-decisions.ts), its buyer's appeal has it looked at again, and that money is held again if
// it still counts for it (./side-state.ts; FQ128, FQ145).
//
// Locks (T24, ADR-057, ADR-077): the case `FOR UPDATE` first, when there is one; then, in ADR-042's order, the
// request and the reservation (`FOR NO KEY UPDATE`) a pickup problem holds, or the subject that serializes
// two cases on it, a payment's order among them; the buyer's uploads last (./uploads.ts `lockMyUploads`); the clock
// after them (T1).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import {
  idempotencyKey,
  outbox,
  requestHash,
  runCommand,
  type Finish,
  type Outcome,
  type Refusing,
} from "./command.ts";
import { lockPlanOf } from "./campaign-places.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { drawReference, lockIntentOf, REFERENCE_DRAWS } from "./intents.ts";
import { paymentOfCase, problemsNow } from "./money/case-money.ts";
import type { PaymentProblem } from "./money/payment-reads.ts";
import { us } from "./money/reads.ts";
import { operatorOf } from "./operators.ts";
import { signPrivatePhotos } from "./photos.ts";
import { allowed, type Refused } from "./pro.ts";
import { heldAt, idsOf } from "./reservation-holds.ts";
import { agreedVariant, agreedVersion, offerAgreed } from "./reservation-making.ts";
import { readBranchRef, readState } from "./reservations.ts";
import { send } from "./respond.ts";
import {
  aboutShop,
  nextStep,
  openSide,
  reopenSide,
  SHOP_PROBLEMS,
  sideCaseOf,
  sideOf,
  type Bearer,
  type CaseDecision,
} from "./shop-side.ts";
import { comesAgain, decidedElsewhere, shopAppeals, sideHolds } from "./side-state.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";
import { lockMyUploads } from "./uploads.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

export type CaseKind =
  | "pickup_problem"
  | "purchase_problem"
  | "payment_problem"
  | "account_recovery"
  | "deletion_request"
  | "other"
  | "shop_sale"
  | "shop_payout"
  | "shop_restriction"
  | "money_recovery"
  | "purchase_not_collected"
  | "purchase_not_supplied";
/**
 * Who opened it: its buyer; Studio, for an account, or by itself for money to get back (./money-recovery.ts) and for what a
 * plan's buyer has to collect (./purchase-cases.ts); or a shop (./branch-cases.ts). A shop's and money to get back have no
 * account.
 */
export type CaseOpener = "buyer" | "studio" | "shop";
export type CaseState = "open" | "in_review" | "resolved" | "appealed";
export type CaseOutcome = "hold_lifted" | "reservation_cancelled" | "closed";

/** A case as the database has it, with its account's masked facts and whether it holds its reservation now. */
export interface CaseRow {
  readonly id: string;
  readonly reference: string;
  /** Null for a shop's, and for money to get back, with the account's two facts below. */
  readonly user_id: string | null;
  readonly opened_by: CaseOpener;
  readonly kind: CaseKind;
  readonly state: CaseState;
  /** As Studio reads it: a case resolved for its buyer waits still while its shop's appeal does (T9). */
  readonly studio_state: CaseState;
  readonly reservation_id: string | null;
  readonly purchase_id: string | null;
  readonly intent_id: string | null;
  readonly payment_id: string | null;
  readonly problem: PaymentProblem | null;
  /** Null for one the server opened by itself: nobody wrote it. */
  readonly statement: string | null;
  readonly assignee_id: string | null;
  readonly assignee_name: string | null;
  readonly outcome: CaseOutcome | null;
  readonly resolution_message: string | null;
  readonly resolution_reason: string | null;
  readonly resolved_by: string | null;
  readonly resolver_name: string | null;
  readonly resolved_us: string | null;
  readonly new_deadline_us: string | null;
  /** What it decided about the shop's money, what went back then, and what became of the product (FQ128). */
  readonly decision: CaseDecision | Bearer | null;
  readonly given_back_xof: number | null;
  readonly product: "returned" | "never_received" | null;
  /** Whether a decision for its buyer waits for the partner's word on a payout: Studio's to know alone (T9). */
  readonly decision_waits: boolean;
  /** Whether nothing is to decide here, of a purchase nobody collected (`decidedElsewhere`). */
  readonly decided_elsewhere: boolean;
  readonly appeal_statement: string | null;
  readonly appealed_us: string | null;
  readonly appeal_answer: string | null;
  readonly answered_us: string | null;
  readonly next_news_us: string | null;
  readonly version: number;
  readonly opened_us: string;
  readonly updated_us: string;
  /** When the buyer's history last changed (`seenAt`): what the buyer reads as the case's last change. */
  readonly seen_us: string;
  readonly account_reference: string | null;
  readonly phone_suffix: string | null;
  /** It keeps something from being handed over (`holdsHandover`). */
  readonly on_hold: boolean;
}

/**
 * The time of the case `c`'s last step its buyer reads (`BUYER_EVENTS`), or of the last date given for their news: so a
 * note, another internal step or anything of the shop's side moves nothing they see (T9), as `updated_at` would.
 */
const seenAt = (tx: postgres.TransactionSql) =>
  tx`(SELECT max(e.at) FROM app.support_case_event e
      WHERE e.case_id = c.id AND e.kind = ANY(${[...BUYER_EVENTS, "news_promised"]}))`;

/**
 * The state of `c` as Studio reads it (`CaseRow.studio_state`). Of a payment taken back, the shop may contest what it was
 * told it bears while the case goes on for the rest.
 */
export const studioState = (tx: postgres.TransactionSql) =>
  tx`(CASE WHEN (c.state = 'resolved' OR c.kind = 'money_recovery') AND ${shopAppeals(tx)} THEN 'appealed'
           ELSE c.state END)`;

/**
 * Whether the case `c` keeps something from being handed over: a pickup problem not resolved whose reservation is still
 * held (`app.check_reservation_whole`); or a buyer's report about the sale of what a plan has for them to collect, not
 * decided (T25; ./reservation-holds.ts `heldByCase`).
 */
export const holdsHandover = (tx: postgres.TransactionSql) => tx`(CASE c.kind
  WHEN 'pickup_problem'
  THEN c.resolved_at IS NULL AND EXISTS (SELECT 1 FROM app.reservation h WHERE h.id = c.reservation_id AND h.on_hold)
  WHEN 'payment_problem'
  THEN EXISTS (SELECT 1 FROM app.branch_case b
               JOIN app.participation its ON its.order_id = b.order_id AND its.ended_at IS NULL
               JOIN app.reservation h ON h.participation_id = its.id AND h.state = 'reserved'
               WHERE b.case_id = c.id AND ${sideHolds(tx)})
  ELSE false END)`;

/** Whether a decision waits to be applied to the case `c` (./case-decisions.ts). */
const decisionWaits = (tx: postgres.TransactionSql) =>
  tx`EXISTS (SELECT 1 FROM app.waiting_decision w WHERE w.case_id = c.id AND w.applied_at IS NULL)`;

/** The cases `rest` selects (a fragment after `WHERE`, on the case `c`, with its order and limit). */
export function caseRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>) {
  return tx<CaseRow[]>`
    SELECT c.id, c.reference, c.user_id, c.opened_by, c.kind, c.state, ${studioState(tx)} AS studio_state,
           c.reservation_id, c.purchase_id, c.intent_id, c.decision, c.given_back_xof::int4 AS given_back_xof, c.product,
           ${decisionWaits(tx)} AS decision_waits, ${decidedElsewhere(tx)} AS decided_elsewhere,
           c.payment_id, c.problem, c.statement, c.assignee_id, au.display_name AS assignee_name, c.outcome, c.resolution_message,
           c.resolution_reason, c.resolved_by, ru.display_name AS resolver_name, ${us(tx, tx`c.resolved_at`)} AS resolved_us,
           ${us(tx, tx`c.new_deadline`)} AS new_deadline_us, c.appeal_statement,
           ${us(tx, tx`c.appealed_at`)} AS appealed_us, c.appeal_answer, ${us(tx, tx`c.answered_at`)} AS answered_us,
           ${us(tx, tx`c.next_news_at`)} AS next_news_us, c.version, ${us(tx, tx`c.opened_at`)} AS opened_us, ${us(tx, tx`c.updated_at`)} AS updated_us,
           ${us(tx, seenAt(tx))} AS seen_us,
           u.reference AS account_reference, pg_catalog.right(p.phone_e164, 2) AS phone_suffix,
           ${holdsHandover(tx)} AS on_hold
    FROM app.support_case c
    LEFT JOIN app.app_user u ON u.id = c.user_id
    LEFT JOIN app.user_phone p ON p.user_id = c.user_id
    LEFT JOIN app.app_user au ON au.id = c.assignee_id
    LEFT JOIN app.app_user ru ON ru.id = c.resolved_by
    WHERE ${rest}
  `;
}

export async function caseRow(tx: postgres.TransactionSql, caseId: string): Promise<CaseRow | undefined> {
  const [row] = await caseRows(tx, tx`c.id = ${caseId}`);
  return row;
}

export const instantOf = (micros: string | null) => contractInstant(fromMicros(micros) ?? 0n);

// ---- The subject.

interface SubjectRow {
  readonly reservation_id: string;
  readonly purchase_id: string;
  readonly reference: string;
  readonly title: string;
  readonly quantity: number;
  readonly branch_id: string;
  readonly reservation_state: string;
  readonly purchase_state: string;
  readonly total_xof: number;
  readonly amount_due_xof: number;
  readonly paid_online_xof: number;
  readonly paid_at_counter_xof: number;
  readonly deadline_us: string;
}

/**
 * A reservation's or purchase's facts at `now` (T1): the purchase's reference, the product's title as
 * reserved (T72), the branch, both states as the buyer's and the branch's reads give them, the total, what's
 * still due at the counter, and what was paid. Never the code (T13), and nothing of the request's budget (T8).
 */
async function counterSubject(
  tx: postgres.TransactionSql,
  where: postgres.PendingQuery<postgres.Row[]>,
  now: ServerNow,
): Promise<SubjectRow | undefined> {
  const at = pgInstant(now.epochMicroseconds);
  const [row] = await tx<SubjectRow[]>`
    SELECT r.id AS reservation_id, pc.id AS purchase_id, pc.reference,
           (SELECT v.title FROM app.catalog_version v
            WHERE v.entry_id = ${agreedVariant(tx)} AND v.number = ${agreedVersion(tx)}) AS title,
           r.quantity, r.branch_id,
           ${readState(tx, at)} AS reservation_state,
           (CASE WHEN d.id IS NOT NULL THEN 'collected'
                 WHEN ${heldAt(tx, at)} THEN 'ready'
                 ELSE 'cancelled' END) AS purchase_state,
           r.total_xof::int4 AS total_xof,
           (CASE WHEN d.id IS NULL AND ${heldAt(tx, at)} THEN pc.amount_due_xof ELSE 0 END)::int4 AS amount_due_xof,
           COALESCE(d.paid_online_xof, 0)::int4 AS paid_online_xof,
           COALESCE(d.paid_at_counter_xof, 0)::int4 AS paid_at_counter_xof,
           ${us(tx, tx`r.deadline`)} AS deadline_us
    FROM app.reservation r
    JOIN app.purchase pc ON pc.reservation_id = r.id
    LEFT JOIN app.redemption d ON d.reservation_id = r.id
    ${offerAgreed(tx)}
    WHERE ${where}
  `;
  return row;
}

interface IntentSubjectRow {
  readonly reference: string;
  readonly title: string;
}

async function intentSubject(tx: postgres.TransactionSql, intentId: string): Promise<IntentSubjectRow | undefined> {
  const [row] = await tx<IntentSubjectRow[]>`
    SELECT i.reference, COALESCE(v.title, rv.wanted) AS title
    FROM app.intent i
    JOIN app.intent_revision rv ON rv.intent_id = i.id AND rv.revision = i.revision
    LEFT JOIN app.catalog_version v ON v.entry_id = rv.entry_id AND v.number = rv.entry_version
    WHERE i.id = ${intentId}
  `;
  return row;
}

/** What a case's subject is, for its buyer (`studio` false) or for Studio, at `now`; null for none. A payment isn't one (`paymentOfCase`). */
export async function subjectOf(
  tx: postgres.TransactionSql,
  row: CaseRow,
  now: ServerNow,
  studio: boolean,
): Promise<{ readonly subject: Record<string, unknown> | null; readonly money: Record<string, unknown> | null }> {
  if (row.intent_id !== null) {
    const found = await intentSubject(tx, row.intent_id);
    if (found === undefined) throw new Error("support-cases: a case's request went missing");
    return {
      subject: { type: "intent", id: row.intent_id, reference: found.reference, title: found.title },
      money: null,
    };
  }
  const where =
    row.reservation_id !== null
      ? tx`r.id = ${row.reservation_id}`
      : row.purchase_id !== null
        ? tx`pc.id = ${row.purchase_id}`
        : null;
  if (where === null) return { subject: null, money: null };
  const found = await counterSubject(tx, where, now);
  if (found === undefined) throw new Error("support-cases: a case's reservation went missing");
  const type = row.reservation_id !== null ? "reservation" : "purchase";
  const subject: Record<string, unknown> = {
    type,
    id: type === "reservation" ? found.reservation_id : found.purchase_id,
    reference: found.reference,
    title: found.title,
    branch: await readBranchRef(tx, found.branch_id),
  };
  if (studio) {
    subject["quantity"] = found.quantity;
    subject["reservation_state"] = found.reservation_state;
    subject["purchase_state"] = found.purchase_state;
    subject["total_xof"] = found.total_xof;
    subject["amount_due_xof"] = found.amount_due_xof;
    subject["deadline"] = instantOf(found.deadline_us);
  }
  // In Stage 2 nothing is paid online and no refund is due through Mon Bro (T44): what the counter took
  // is shown as it was.
  const money = {
    paid_online_xof: found.paid_online_xof,
    paid_at_counter_xof: found.paid_at_counter_xof,
    refund_due_xof: 0,
  };
  return { subject, money };
}

// ---- History and evidence.

interface EventRow {
  readonly kind: string;
  readonly at_us: string;
  readonly text: string | null;
  readonly photos: number;
  readonly proofs: number;
  readonly operator_id: string | null;
  readonly operator_name: string | null;
  readonly next_news_us: string | null;
}

/** The buyer's eight steps (the contract's SupportEventKind): never a note or an account action. */
const BUYER_EVENTS = new Set([
  "opened",
  "evidence_added",
  "buyer_message",
  "taken",
  "support_message",
  "resolved",
  "appealed",
  "appeal_answered",
]);

/** Whose history it is: its buyer's; or Studio's, with what was done through the account for whoever opens accounts. */
type HistoryReader = "buyer" | "studio" | "studio_accounts";

export async function historyOf(
  tx: postgres.TransactionSql,
  caseId: string,
  reader: HistoryReader,
): Promise<Record<string, unknown>[]> {
  const studio = reader !== "buyer";
  // Its buyer's are read from their own table alone (T9); Studio's have the shop's between them, by one count of steps:
  // taken, once, for a shop's appeal that its buyer isn't told of. One that follows what a shop owes has, by their hours,
  // what was written between them in the case decided, since that decision and until its own end.
  const decidedCase = studio ? await sideCaseOf(tx, caseId) : caseId;
  const follows = decidedCase !== caseId;
  const written = tx`s.kind IN ('question', 'message', 'answer')`;
  const theirs = follows
    ? tx`${written} AND s.position > (SELECT max(d.position) FROM app.branch_case_event d
                                      WHERE d.branch_case_id = b.id AND d.kind = 'decided')
         AND s.at <= coalesce((SELECT c.resolved_at FROM app.support_case c WHERE c.id = ${caseId}), 'infinity')`
    : tx`(s.kind IN ('appealed', 'appeal_answered')
          -- What someone told it that it bears of a payment taken back is a step of its own, unless the case ended with
          -- those words. What the server says to it as it ends one by itself isn't.
          OR ((${written} OR (s.kind = 'decided' AND b.kind = 'payment_taken_back' AND s.operator_id IS NOT NULL))
              AND NOT EXISTS (SELECT 1 FROM app.support_case_event t
                              WHERE t.case_id = b.case_id AND t.kind = 'resolved' AND t.at = s.at AND t.text = s.text))
          OR (s.kind = 'taken' AND NOT EXISTS (SELECT 1 FROM app.support_case_event t
                                               WHERE t.case_id = b.case_id AND t.kind = 'taken'
                                                 AND t.position = s.position - 1 AND t.at = s.at)))`;
  const shops = studio
    ? tx`UNION ALL
         SELECT s.position, CASE s.kind WHEN 'question' THEN 'shop_asked' WHEN 'answer' THEN 'shop_answered'
                                        WHEN 'taken' THEN 'taken' WHEN 'decided' THEN 'shop_message'
                                        ELSE 'shop_' || s.kind END,
                s.at, s.text, s.photos, 0, s.operator_id, NULL, true
         FROM app.branch_case_event s JOIN app.branch_case b ON b.id = s.branch_case_id
         WHERE b.case_id = ${decidedCase} AND ${theirs}`
    : tx``;
  const rows = await tx<EventRow[]>`
    SELECT e.kind, ${us(tx, tx`e.at`)} AS at_us, e.text, e.photos, e.proofs, e.operator_id, o.display_name AS operator_name,
           ${us(tx, tx`e.next_news_at`)} AS next_news_us
    FROM (SELECT position, kind, at, text, photos, proofs, operator_id, next_news_at, false AS shops
          FROM app.support_case_event WHERE case_id = ${caseId} ${shops}) e
    LEFT JOIN app.app_user o ON o.id = e.operator_id
    ORDER BY ${follows ? tx`e.at, e.kind IN ('money_returned', 'resolved'), e.shops,` : tx``} e.position
  `;
  return rows
    .filter(({ kind }) => (studio ? reader === "studio_accounts" || kind !== "account_action" : BUYER_EVENTS.has(kind)))
    .map((row) => ({
      kind: row.kind,
      at: instantOf(row.at_us),
      ...(row.text === null ? {} : { text: row.text }),
      ...(row.photos === 0 ? {} : { photos: row.photos }),
      ...(row.proofs === 0 ? {} : { proofs: row.proofs }),
      ...(row.next_news_us === null ? {} : { next_news_at: instantOf(row.next_news_us) }),
      ...(studio && row.operator_id !== null ? { by: operatorOf(row.operator_id, row.operator_name) } : {}),
    }));
}

/** A case's evidence, in order, as PrivatePhoto stubs: their URLs are signed after the commit (`signEvidence`). */
export async function evidenceOf(tx: postgres.TransactionSql, caseId: string): Promise<Record<string, unknown>[]> {
  const rows = await tx<{ upload_id: string }[]>`
    SELECT upload_id FROM app.support_case_photo WHERE case_id = ${caseId} ORDER BY position
  `;
  return rows.map((row) => ({ id: row.upload_id }));
}

/**
 * Signs the evidence in `answer`, a case or a shop's side of one, after the transaction (./photos.ts
 * `signPrivatePhotos`; T14, T24). Nothing it adds is ever kept: a receipt stores the answer without it.
 */
export async function signEvidence(
  deps: Pick<Deps, "storage" | "sql" | "clock">,
  answer: Record<string, unknown>,
): Promise<void> {
  const photos = answer["evidence"];
  if (!Array.isArray(photos) || photos.length === 0) return;
  await signPrivatePhotos(deps, photos as Record<string, unknown>[]);
}

/** `runCommand`'s finish for the buyer's case: its evidence's URLs signed for them (T14). */
function finishCase(deps: Deps): Finish {
  return async (answer) => {
    const out = structuredClone(answer) as Record<string, unknown>;
    await signEvidence(deps, out);
    return out;
  };
}

// ---- The buyer's view.

/** The case as its buyer reads it (the contract's SupportCase), its evidence unsigned. */
export async function buyerCase(
  tx: postgres.TransactionSql,
  caseId: string,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const row = await caseRow(tx, caseId);
  if (row === undefined) throw new Error("support-cases: a case went missing in its own transaction");
  const about = await subjectOf(tx, row, now, false);
  const paid = await paymentOfCase(tx, row, now);
  const money = about.money ?? paid?.money ?? null;
  return {
    id: row.id,
    reference: row.reference,
    kind: row.kind,
    state: row.state,
    ...(about.subject === null ? {} : { subject: about.subject }),
    ...(paid === null ? {} : { payment: paid.payment }),
    statement: row.statement,
    evidence: await evidenceOf(tx, caseId),
    on_hold: row.on_hold,
    history: await historyOf(tx, caseId, "buyer"),
    ...(row.outcome === null || row.resolution_message === null
      ? {}
      : {
          resolution: {
            outcome: row.outcome,
            message: row.resolution_message,
            decided_at: instantOf(row.resolved_us),
            ...(row.new_deadline_us === null ? {} : { new_deadline: instantOf(row.new_deadline_us) }),
            ...(money === null ? {} : { money }),
          },
        }),
    ...appealOf(row),
    ...nextNewsOf(row),
    opened_at: instantOf(row.opened_us),
    updated_at: instantOf(row.seen_us),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/** The date the buyer was given for their next news, while the case goes on (spec §19). */
export const nextNewsOf = ({ next_news_us: at }: CaseRow) => (at === null ? {} : { next_news_at: instantOf(at) });

export function appealOf(row: CaseRow): Record<string, unknown> {
  if (row.appeal_statement === null) return {};
  return {
    appeal: {
      statement: row.appeal_statement,
      sent_at: instantOf(row.appealed_us),
      ...(row.appeal_answer === null ? {} : { answer: row.appeal_answer, answered_at: instantOf(row.answered_us) }),
    },
  };
}

function callerId(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "person" ? actor.userId : "";
}

/** Whether the caller may read and add to `caseId` (`decide`'s `case.own`): anything else is missing (T7). */
async function mayAtCase(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  caseId: string,
): Promise<{ readonly person: Person; readonly now: ServerNow } | Refused> {
  const [row] = await tx<{ user_id: string | null; opened_by: CaseOpener }[]>`
    SELECT user_id, opened_by FROM app.support_case WHERE id = ${caseId}
  `;
  if (row === undefined || row.user_id === null || row.opened_by === "shop") {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : { refusal: "NOT_FOUND" };
  }
  return allowed(deps, tx, request, { action: "case.own", buyerId: row.user_id, openedBy: row.opened_by }, false);
}

const PHOTOS: Refused = { refusal: "NOT_FOUND", facts: { param: "photo_upload_ids" } };
const NOT_READY: Refused = { refusal: "MEDIA_NOT_READY", facts: { param: "photo_upload_ids" } };

/**
 * Whether `ids` may be attached to a case of the caller's: each the caller's own upload by the
 * authorization module (`decide`'s `upload.own`, T6), made as evidence (`case_evidence`), never attached to
 * a case before and not discarded (FQ40), else NOT_FOUND (T7); then, separately (`ready`), each ready, else
 * MEDIA_NOT_READY. Read after the uploads' lock, so it sees an attachment committed while this waited.
 */
async function evidenceRefused(
  tx: postgres.TransactionSql,
  who: { readonly person: Person; readonly now: ServerNow },
  ids: readonly string[],
): Promise<{ readonly refused?: Refused; readonly ready: boolean }> {
  if (ids.length === 0) return { ready: true };
  const rows = await tx<
    { merchant_id: string | null; uploader_id: string; purpose: string; status: string; attached: boolean }[]
  >`
    SELECT u.merchant_id, u.uploader_id, u.purpose, u.status,
           EXISTS (SELECT 1 FROM app.support_case_photo s WHERE s.upload_id = u.id) AS attached
    FROM app.upload u WHERE u.id = ANY (${[...ids]})
  `;
  const attachable = rows.filter(
    (row) =>
      decide(
        who.person,
        { action: "upload.own", uploaderId: row.merchant_id === null ? row.uploader_id : "", purpose: row.purpose },
        who.now,
      ).allowed &&
      row.purpose === "case_evidence" &&
      row.status !== "discarded" &&
      !row.attached,
  );
  if (attachable.length !== ids.length) return { refused: PHOTOS, ready: false };
  return { ready: attachable.every((row) => row.status === "ready") };
}

/** Adds a step to the case's history, after every step of either side (./shop-side.ts); answers its position. */
export async function addEvent(
  tx: postgres.TransactionSql,
  caseId: string,
  event: {
    readonly kind: string;
    readonly text: string | null;
    readonly photos: number;
    /** With a note: the proofs it attaches. */
    readonly proofs?: number;
    readonly operatorId: string | null;
    /** With `news_promised`, as the database takes it. */
    readonly nextNewsAt?: string;
  },
  now: ServerNow,
): Promise<number> {
  const [row] = await tx<{ position: number }[]>`
    INSERT INTO app.support_case_event (case_id, position, kind, at, text, photos, proofs, operator_id, next_news_at)
    VALUES (${caseId}, ${nextStep(tx, caseId)}, ${event.kind}, ${pgInstant(now.epochMicroseconds)}, ${event.text},
            ${event.photos}, ${event.proofs ?? 0}, ${event.operatorId}, ${event.nextNewsAt ?? null})
    RETURNING position
  `;
  if (row === undefined) throw new Error("support-cases: a step wasn't added");
  return row.position;
}

/** Attaches `ids` to the case, after its photos, under the step at `eventPosition`. */
export async function attachEvidence(
  tx: postgres.TransactionSql,
  caseId: string,
  ids: readonly string[],
  eventPosition: number,
  now: ServerNow,
): Promise<void> {
  if (ids.length === 0) return;
  const [last] = await tx<{ position: number }[]>`
    SELECT COALESCE(MAX(position), 0)::int4 AS position FROM app.support_case_photo WHERE case_id = ${caseId}
  `;
  const first = (last?.position ?? 0) + 1;
  for (const [index, id] of ids.entries()) {
    await tx`
      INSERT INTO app.support_case_photo (case_id, upload_id, position, event_position, attached_at)
      VALUES (${caseId}, ${id}, ${first + index}, ${eventPosition}, ${pgInstant(now.epochMicroseconds)})
    `;
  }
}

// ---- Opening a case.

interface CaseCreate {
  readonly kind: "pickup_problem" | "purchase_problem" | "payment_problem" | "deletion_request" | "other";
  readonly payment?: { readonly payment_id: string; readonly problem: PaymentProblem };
  readonly subject?: { readonly type: "reservation" | "purchase" | "intent"; readonly id: string };
  readonly statement: string;
  readonly photo_upload_ids?: readonly string[];
}

/** The subject as the database has it, read with no lock: its buyer, and the reservation behind a purchase. */
interface Found {
  readonly buyerId: string;
  /** Null for a reservation or a purchase made at a price, which has no request (ADR-072). */
  readonly intentId: string | null;
  readonly reservationId: string | null;
  readonly purchaseId: string | null;
  /** Its reservation or purchase is one a plan made, whose case is its payment's (ADR-078). */
  readonly ofPlan: boolean;
}

async function findSubject(tx: postgres.TransactionSql, subject: CaseCreate["subject"]): Promise<Found | undefined> {
  if (subject === undefined) return undefined;
  if (!ID.test(subject.id)) return undefined;
  if (subject.type === "intent") {
    const [row] = await tx<{ user_id: string }[]>`SELECT user_id FROM app.intent WHERE id = ${subject.id}`;
    return row && { buyerId: row.user_id, intentId: subject.id, reservationId: null, purchaseId: null, ofPlan: false };
  }
  const [row] = await tx<
    { user_id: string; intent_id: string | null; reservation_id: string; purchase_id: string; of_plan: boolean }[]
  >`
    SELECT r.user_id, r.intent_id, r.id AS reservation_id, pc.id AS purchase_id, r.source = 'campaign' AS of_plan
    FROM app.reservation r JOIN app.purchase pc ON pc.reservation_id = r.id
    WHERE ${subject.type === "reservation" ? tx`r.id = ${subject.id}` : tx`pc.id = ${subject.id}`}
  `;
  return (
    row && {
      buyerId: row.user_id,
      intentId: row.intent_id,
      reservationId: row.reservation_id,
      purchaseId: row.purchase_id,
      ofPlan: row.of_plan,
    }
  );
}

/** Locks what serializes two cases about the subject, in ADR-042's order: its request, then its reservation. */
async function lockSubject(tx: postgres.TransactionSql, found: Found | undefined): Promise<void> {
  if (found === undefined) return;
  await lockIntentOf(tx, found.intentId);
  if (found.reservationId !== null)
    await tx`SELECT 1 FROM app.reservation WHERE id = ${found.reservationId} FOR NO KEY UPDATE`;
}

/** The payment a case is about, as the database has it, read with no lock: its order's buyer and shop. */
interface FoundPayment {
  readonly buyerId: string;
  readonly orderId: string;
  readonly branch: { readonly id: string; readonly merchantId: string };
}

async function findPayment(tx: postgres.TransactionSql, paymentId: string): Promise<FoundPayment | undefined> {
  const [row] = await tx<{ user_id: string; order_id: string; branch_id: string; merchant_id: string }[]>`
    SELECT o.user_id, o.id AS order_id, o.branch_id, b.merchant_id
    FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id JOIN app.branch b ON b.id = o.branch_id
    WHERE p.id = ${paymentId}
  `;
  return (
    row && {
      buyerId: row.user_id,
      orderId: row.order_id,
      branch: { id: row.branch_id, merchantId: row.merchant_id },
    }
  );
}

/** Whether the kind and the subject go together (the contract's SupportCaseCreate). */
function fits(kind: CaseCreate["kind"], subject: CaseCreate["subject"]): boolean {
  switch (kind) {
    case "pickup_problem":
      return subject?.type === "reservation";
    case "purchase_problem":
      return subject?.type === "purchase";
    case "payment_problem":
    case "deletion_request":
      return subject === undefined;
    case "other":
      return true;
  }
}

/**
 * Opens a case (createSupportCase; B30; spec §17), as one command (T54): the receipt; the policy holding
 * nothing; the subject found with no lock, and NOT_FOUND naming `subject` unless it's the caller's own
 * (`decide`'s `reservation.own` or `intent.own`, T6, T7); then the locks (ADR-057): the subject's request
 * and reservation `FOR NO KEY UPDATE` (a purchase's reservation, a request alone), the uploads last; the
 * policy again with the clock after them (T1). In the contract's order: an upload not the caller's own
 * evidence NOT_FOUND naming `photo_upload_ids`; a kind and a subject that don't go together, or a reservation
 * or a purchase a plan made, INVALID_REQUEST naming `subject`; a photo not ready MEDIA_NOT_READY; a pickup problem
 * on a reservation that doesn't read reserved now, a purchase problem on a purchase not handed over, a problem the payment doesn't have now, or a
 * subject with a case not resolved, STATE_CONFLICT. Then the case, its first step, its photos, and for a pickup problem the hold: the
 * reservation `on_hold` one version up, its request reserved with no end, and the time left kept (FQ73).
 * Events with ids only (T46).
 */
export async function createSupportCase(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as CaseCreate;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerId(request),
    operationId: "createSupportCase",
    key,
    hash: requestHash(request.method, request.url, body),
    // The case is the caller's own: the same caller, signed in, replays it.
    mayReplay: async (tx: postgres.TransactionSql): Promise<Refusing> => {
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      return "refusal" in who ? who : undefined;
    },
  };
  const photoIds = body.photo_upload_ids ?? [];
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const first = await allowed(deps, tx, request, { action: "app.call" }, false);
      if ("refusal" in first) return first;
      const found = await findSubject(tx, body.subject);
      const notFound: Refused = { refusal: "NOT_FOUND", facts: { param: "subject" } };
      if (body.subject !== undefined) {
        if (found === undefined) return notFound;
        const action = body.subject.type === "intent" ? "intent.own" : "reservation.own";
        if (!decide(first.person, { action, buyerId: found.buyerId }, first.now).allowed) return notFound;
      }
      const paid = body.payment === undefined ? undefined : await findPayment(tx, body.payment.payment_id);
      if (body.payment !== undefined) {
        const asked = { action: "payment.own", buyerId: paid?.buyerId ?? "" } as const;
        if (!decide(first.person, asked, first.now).allowed)
          return { refusal: "NOT_FOUND", facts: { param: "payment" } };
      }
      // The locks, in ADR-042's order: the request, then the reservation; the uploads last.
      await lockSubject(tx, found);
      // What decides about a payment's money, and so about what may be reported of it (ADR-077).
      if (paid !== undefined) await tx`SELECT 1 FROM app.paid_order WHERE id = ${paid.orderId} FOR UPDATE`;
      await lockMyUploads(tx, first.person.userId, photoIds);
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      if ("refusal" in who) return who;
      const { now } = who;
      const evidence = await evidenceRefused(tx, who, photoIds);
      if (evidence.refused) return evidence.refused;
      // About what a plan's buyer collects, the case is their payment's (ADR-078): no other knows of the money.
      if (!fits(body.kind, body.subject) || found?.ofPlan === true)
        return { refusal: "INVALID_REQUEST", facts: { param: "subject" } };
      if ((body.kind === "payment_problem") !== (body.payment !== undefined))
        return { refusal: "INVALID_REQUEST", facts: { param: "payment" } };
      if (!evidence.ready) return NOT_READY;
      const state = await subjectState(tx, body, found, now);
      if (state !== undefined) return state;
      // Something the payment doesn't have now, or that its case not resolved leaves out (FQ130): add to that case instead.
      if (
        body.payment !== undefined &&
        !(await problemsNow(tx, body.payment.payment_id, now)).includes(body.payment.problem)
      )
        return { refusal: "STATE_CONFLICT" };

      const caseId = newId("cas");
      const at = pgInstant(now.epochMicroseconds);
      const held = body.kind === "pickup_problem" && found?.reservationId != null ? found : undefined;
      // The time left on the reservation, in whole microseconds from the clock read after its lock (FQ73).
      let holdLeft: string | null = null;
      if (held !== undefined) {
        const [left] = await tx<{ deadline_us: string }[]>`
          SELECT ${us(tx, tx`deadline`)} AS deadline_us FROM app.reservation WHERE id = ${held.reservationId}
        `;
        const deadline = fromMicros(left?.deadline_us ?? null);
        if (deadline === null) throw new Error("support-cases: a held reservation went missing");
        holdLeft = String(deadline - now.epochMicroseconds);
      }
      await insertCase(tx, {
        id: caseId,
        userId: who.person.userId,
        kind: body.kind,
        openedBy: "buyer",
        reservationId: body.subject?.type === "reservation" ? (found?.reservationId ?? null) : null,
        purchaseId: body.subject?.type === "purchase" ? (found?.purchaseId ?? null) : null,
        intentId: body.subject?.type === "intent" ? (found?.intentId ?? null) : null,
        ...(body.payment === undefined ? {} : { payment: body.payment }),
        statement: body.statement,
        holdLeft,
        at,
      });
      const opened = await addEvent(
        tx,
        caseId,
        { kind: "opened", text: body.statement, photos: photoIds.length, operatorId: null },
        now,
      );
      await attachEvidence(tx, caseId, photoIds, opened, now);
      if (held?.reservationId != null) await startHold(tx, held.reservationId, request.id, now);
      // A problem with the shop: its own side, in our words alone (T9), which holds that sale's money from now (T42),
      // unless the sale is reported again (FQ145).
      if (paid !== undefined && body.payment !== undefined && aboutShop(body.payment.problem)) {
        const side = { caseId, branch: paid.branch, kind: "dispute", orderId: paid.orderId } as const;
        await openSide(tx, side, request.id, now);
      }
      await outbox(tx, {
        type: "support_case.opened",
        aggregateType: "support_case",
        aggregateId: caseId,
        aggregateVersion: 1,
        requestId: request.id,
        now,
        payload: { case_id: caseId },
      });
      const value = await buyerCase(tx, caseId, now);
      return { ok: { status: 201, audience: "self", schema: "SupportCase", value, now } };
    },
    finishCase(deps),
  );
}

/**
 * The subject's state for the case, under its locks at `now` (T1): a pickup problem's reservation reads
 * reserved; a purchase problem's purchase was handed over; and no case not resolved names the subject.
 */
async function subjectState(
  tx: postgres.TransactionSql,
  body: CaseCreate,
  found: Found | undefined,
  now: ServerNow,
): Promise<Refused | undefined> {
  if (found === undefined || body.subject === undefined) return undefined;
  const at = pgInstant(now.epochMicroseconds);
  const conflict: Refused = { refusal: "STATE_CONFLICT" };
  if (body.kind === "pickup_problem") {
    const [row] = await tx<{ reserved: boolean }[]>`
      SELECT ${heldAt(tx, at)} AS reserved
      FROM app.reservation r WHERE r.id = ${found.reservationId}
    `;
    if (row?.reserved !== true) return conflict;
  }
  if (body.kind === "purchase_problem") {
    const [row] = await tx<{ collected: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM app.redemption d WHERE d.purchase_id = ${found.purchaseId}) AS collected
    `;
    if (row?.collected !== true) return conflict;
  }
  const column =
    body.subject.type === "intent"
      ? tx`intent_id = ${found.intentId}`
      : body.subject.type === "reservation"
        ? tx`reservation_id = ${found.reservationId}`
        : tx`purchase_id = ${found.purchaseId}`;
  // One case not resolved per subject (open, in review or appealed): add to it instead. A reservation's
  // pickup problem apart (FQ90's default): it opens while no case holds the reservation, beside a case of
  // another kind or a pickup problem under appeal, since only it can stop the handover and the deadline.
  const waiting =
    body.kind === "pickup_problem" ? tx`kind = 'pickup_problem' AND resolved_at IS NULL` : tx`state <> 'resolved'`;
  const [open] = await tx<{ open: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM app.support_case WHERE ${column} AND ${waiting}) AS open
  `;
  return open?.open === true ? conflict : undefined;
}

/** Inserts the case with a fresh reference: a label only, unique among cases. */
export async function insertCase(
  tx: postgres.TransactionSql,
  facts: {
    readonly id: string;
    readonly kind: CaseKind;
    readonly openedBy: CaseOpener;
    /** The operator, or who acted at the shop; none for its buyer's, or for one the server opens by itself. */
    readonly openerId?: string;
    /** None for a shop's, or for money to get back. */
    readonly userId?: string;
    readonly reservationId?: string | null;
    readonly purchaseId?: string | null;
    readonly intentId?: string | null;
    readonly payment?: { readonly payment_id: string; readonly problem?: PaymentProblem };
    /** What its shop owes, with money to get back (./money/shop-debts.ts). */
    readonly debtId?: string;
    readonly statement?: string;
    /** The time left on a held reservation, in whole microseconds. */
    readonly holdLeft?: string | null;
    readonly at: string;
  },
): Promise<void> {
  for (let draw = 0; draw < REFERENCE_DRAWS; draw++) {
    const reference = drawReference();
    const [taken] = await tx<{ taken: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM app.support_case WHERE reference = ${reference}) AS taken
    `;
    if (taken?.taken === true) continue;
    await tx`
      INSERT INTO app.support_case (id, reference, user_id, opened_by, opener_id, kind, reservation_id, purchase_id,
                                    intent_id, payment_id, debt_id, problem, statement, state, hold_left, version,
                                    opened_at, updated_at)
      VALUES (${facts.id}, ${reference}, ${facts.userId ?? null}, ${facts.openedBy}, ${facts.openerId ?? null},
              ${facts.kind}, ${facts.reservationId ?? null}, ${facts.purchaseId ?? null}, ${facts.intentId ?? null},
              ${facts.payment?.payment_id ?? null}, ${facts.debtId ?? null}, ${facts.payment?.problem ?? null},
              ${facts.statement ?? null}, 'open', ${facts.holdLeft ?? null}::int8 * interval '1 microsecond', 1, ${facts.at}, ${facts.at})
    `;
    return;
  }
  throw new Error("support-cases: no free case reference after every draw");
}

/**
 * Holds the reservation for its pickup problem (spec §14, §17): `on_hold`, one version up; its request
 * reserved with no end (`app.check_reservation_whole`), one version up, or still removed with none if Studio
 * removed it since (db/migrations/0035; FQ74); `reservation.held` with ids only
 * (T46). The lapse job stays queued: due at the old deadline, it finds the hold and ends
 * (./reservation-lapse.ts), and a lift queues it again.
 */
async function startHold(
  tx: postgres.TransactionSql,
  reservationId: string,
  requestId: string,
  now: ServerNow,
): Promise<void> {
  const at = pgInstant(now.epochMicroseconds);
  const [moved] = await tx<(Parameters<typeof idsOf>[0] & { readonly version: number })[]>`
    UPDATE app.reservation SET on_hold = true, version = version + 1, updated_at = ${at}
    WHERE id = ${reservationId} RETURNING id, version, branch_id, intent_id, offer_id
  `;
  if (moved === undefined) throw new Error("support-cases: a held reservation went missing");
  if (moved.intent_id !== null) {
    await tx`
      UPDATE app.intent
      SET reserved_until = CASE WHEN state = 'removed' THEN NULL ELSE 'infinity'::timestamptz END,
          version = version + 1, updated_at = ${at}
      WHERE id = ${moved.intent_id}
    `;
  }
  await outbox(tx, {
    type: "reservation.held",
    aggregateType: "reservation",
    aggregateId: reservationId,
    aggregateVersion: moved.version,
    requestId,
    now,
    payload: idsOf(moved),
  });
}

// ---- The buyer's reads.

/** The case as its buyer reads it (getSupportCase; B30); another's, or one Studio opened, NOT_FOUND (T7). */
export async function getSupportCase(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayAtCase(deps, tx, request, caseId);
    if ("refusal" in who) return who;
    return { value: await buyerCase(tx, caseId, who.now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  const out = structuredClone(answer.value);
  await signEvidence(deps, out);
  return send(reply, 200, "self", "SupportCase", out);
}

/**
 * The cases the buyer opened (listMySupportCases; B30, Moi): open, in review and appealed first, then by
 * the last step they read, the newest first (`seenAt`), then id; one state's when asked; never a case Studio opened. The cursor is a case of theirs.
 */
export async function listMySupportCases(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { state?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const state = query.state ?? null;
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const mine = tx`c.user_id = ${who.person.userId} AND c.opened_by = 'buyer'`;
    const sortKey = tx`(CASE WHEN c.state = 'resolved' THEN 1 ELSE 0 END),
                      -(EXTRACT(EPOCH FROM ${seenAt(tx)}) * 1000000)::int8, c.id COLLATE "C"`;
    let after: postgres.PendingQuery<postgres.Row[]> = tx`true`;
    if (query.cursor !== undefined) {
      if (!ID.test(query.cursor)) return { invalid: "cursor" };
      const [from] = await tx<{ id: string }[]>`
        SELECT c.id FROM app.support_case c WHERE c.id = ${query.cursor} AND ${mine}
      `;
      if (!from) return { invalid: "cursor" };
      after = tx`(${sortKey}) > (SELECT ${sortKey} FROM app.support_case c WHERE c.id = ${query.cursor})`;
    }
    const rows = await caseRows(
      tx,
      tx`${mine} AND (${state}::text IS NULL OR c.state = ${state}) AND ${after}
         ORDER BY ${sortKey} LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    const items = [];
    for (const row of shown) {
      const { subject } = await subjectOf(tx, row, who.now, false);
      const paid = await paymentOfCase(tx, row, who.now);
      items.push({
        id: row.id,
        reference: row.reference,
        kind: row.kind,
        state: row.state,
        ...(subject === null ? {} : { subject }),
        ...(paid === null ? {} : { payment: paid.payment }),
        on_hold: row.on_hold,
        opened_at: instantOf(row.opened_us),
        updated_at: instantOf(row.seen_us),
      });
    }
    return {
      page: {
        items,
        ...(last === undefined ? {} : { next_cursor: last.id }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "self", "SupportCasePage", answer.page);
}

// ---- The buyer's additions.

interface Addition {
  readonly text?: string;
  readonly photo_upload_ids?: readonly string[];
}

/** A case as its lock found it. */
export interface LockedCase {
  readonly state: CaseState;
  readonly version: number;
  readonly user_id: string | null;
  readonly opened_by: CaseOpener;
  readonly kind: CaseKind;
  readonly problem: PaymentProblem | null;
  readonly decision: CaseDecision | Bearer | null;
  /** Whether another decision waits to be applied: nothing else ends the case meanwhile. */
  readonly decision_waits: boolean;
}

/** As it stands under its order's lock too. */
export interface LockedWithOrder extends LockedCase {
  /** Whether nothing is to decide here, of a purchase nobody collected (`decidedElsewhere`). */
  readonly decided_elsewhere: boolean;
}

/**
 * As `lockCase`, then the plan the case is about a place of, and its order, if any (T24, ADR-077, ADR-079): what decides
 * about its money, and whether another case may be about it. For a command that writes in the case or reads its money: the
 * clock comes after (T1).
 *
 * A case that decided for its buyer once its shop was paid, and the one that follows what the shop owes, share that
 * shop's side, so both are locked, the decided one first.
 */
export async function lockCaseAndOrder(
  tx: postgres.TransactionSql,
  caseId: string,
): Promise<LockedWithOrder | undefined> {
  const [followed] = await tx<{ id: string }[]>`
    SELECT s.decided_case_id AS id FROM app.support_case c JOIN app.shop_debt s ON s.id = c.debt_id WHERE c.id = ${caseId}
  `;
  if (followed !== undefined) await lockCase(tx, followed.id);
  const held = await lockCase(tx, caseId);
  await tx`
    SELECT 1 FROM app.support_case WHERE debt_id = (SELECT id FROM app.shop_debt WHERE decided_case_id = ${caseId})
    FOR UPDATE
  `;
  const orders = tx`
    SELECT p.order_id FROM app.support_case c JOIN app.payment p ON p.id = c.payment_id WHERE c.id = ${caseId}
    UNION ALL
    SELECT b.order_id FROM app.branch_case b WHERE b.case_id = ${caseId} AND b.order_id IS NOT NULL`;
  await lockPlanOf(tx, orders);
  await tx`SELECT 1 FROM app.paid_order WHERE id = ANY (ARRAY(${orders})) FOR UPDATE`;
  if (held === undefined) return undefined;
  const [its] = await tx<{ elsewhere: boolean }[]>`
    SELECT ${decidedElsewhere(tx)} AS elsewhere FROM app.support_case c WHERE c.id = ${caseId}
  `;
  return { ...held, decided_elsewhere: its?.elsewhere === true };
}

/** Locks the case `FOR UPDATE` (ADR-057), with its shop's side behind it, and reads its state. */
export async function lockCase(tx: postgres.TransactionSql, caseId: string): Promise<LockedCase | undefined> {
  const [row] = await tx<Omit<LockedCase, "decision_waits">[]>`
    SELECT state, version, user_id, opened_by, kind, problem, decision
    FROM app.support_case WHERE id = ${caseId} FOR UPDATE
  `;
  if (row === undefined) return undefined;
  // Read once the lock is held: whoever held it before may have recorded one.
  const [its] = await tx<{ waits: boolean }[]>`
    SELECT ${decisionWaits(tx)} AS waits FROM app.support_case c WHERE c.id = ${caseId}
  `;
  return { ...row, decision_waits: its?.waits === true };
}

/** Moves the case one version up at `now`, with `set` (a fragment of assignments, or none). */
export async function bumpCase(
  tx: postgres.TransactionSql,
  caseId: string,
  now: ServerNow,
  set?: postgres.PendingQuery<postgres.Row[]>,
): Promise<number> {
  const at = pgInstant(now.epochMicroseconds);
  const [row] = await tx<{ version: number }[]>`
    UPDATE app.support_case SET ${set === undefined ? tx`` : tx`${set},`} version = version + 1, updated_at = ${at}
    WHERE id = ${caseId} RETURNING version
  `;
  if (row === undefined) throw new Error("support-cases: a case went missing in its own transaction");
  return row.version;
}

/** Moves the case that follows what a shop owes by the decision of `caseId`, while it goes on: that shop just wrote. */
export async function bumpFollowing(tx: postgres.TransactionSql, caseId: string, now: ServerNow): Promise<void> {
  const [its] = await tx<{ id: string }[]>`
    SELECT c.id FROM app.shop_debt s JOIN app.support_case c ON c.debt_id = s.id AND c.state <> 'resolved'
    WHERE s.decided_case_id = ${caseId}
  `;
  if (its !== undefined) await bumpCase(tx, its.id, now);
}

/** What the case `caseId` is about, unless it's a payment or nothing. */
async function subjectAt(tx: postgres.TransactionSql, caseId: string): Promise<Found | undefined> {
  const [row] = await tx<{ type: "reservation" | "purchase" | "intent"; id: string }[]>`
    SELECT CASE WHEN reservation_id IS NOT NULL THEN 'reservation' WHEN purchase_id IS NOT NULL THEN 'purchase'
                ELSE 'intent' END AS type, coalesce(reservation_id, purchase_id, intent_id) AS id
    FROM app.support_case WHERE id = ${caseId} AND num_nonnulls(reservation_id, purchase_id, intent_id) = 1
  `;
  return findSubject(tx, row);
}

/**
 * Whether another case about what `c` is about goes on, that `c` would have waited for to be opened: a pickup problem
 * whose hold ended stands beside any other (FQ90), and a problem with a shop beside a case about something else (FQ130).
 * Once its product was found supplied as agreed, each decision about a sale may be contested whatever else goes on (FQ145).
 */
const anotherGoesOn = (tx: postgres.TransactionSql) => {
  const withShop = (one: "c" | "other") => tx`coalesce(${tx(one)}.problem = ANY (${[...SHOP_PROBLEMS]}), false)`;
  return tx`EXISTS (
    SELECT 1 FROM app.support_case other
    WHERE other.id <> c.id AND other.state <> 'resolved' AND c.kind <> 'pickup_problem'
      -- The server's own, which its buyer never reads (T9): it takes the place of none of theirs.
      AND other.opened_by <> 'studio'
      AND (other.reservation_id = c.reservation_id OR other.purchase_id = c.purchase_id OR other.intent_id = c.intent_id
           OR (other.payment_id = c.payment_id AND ${withShop("other")} = ${withShop("c")}
               AND NOT EXISTS (SELECT 1 FROM app.branch_case b
                               WHERE b.case_id IN (other.id, c.id) AND ${comesAgain(tx)}))))`;
};

function buyerReceipt(deps: Deps, request: FastifyRequest, operationId: string, caseId: string, key: string) {
  return {
    callerId: callerId(request),
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: async (tx: postgres.TransactionSql): Promise<Refusing> => {
      const who = await mayAtCase(deps, tx, request, caseId);
      return "refusal" in who ? who : undefined;
    },
  };
}

/**
 * Adds to a case not resolved (addSupportCaseMessage; B30 "Ajouter une précision", "Renvoyer cette
 * photo"), as one command (T54): the policy holding nothing (`case.own`); the case `FOR UPDATE`, the
 * uploads last; the policy again with the clock after them (T1); an upload not the caller's own evidence
 * NOT_FOUND naming it; a photo not ready MEDIA_NOT_READY; a resolved case STATE_CONFLICT (appeal it). One
 * step: the text as `buyer_message`, with the photos it adds, or the photos alone as `evidence_added`.
 */
export async function addSupportCaseMessage(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const body = request.body as Addition;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    // The policy first, so a caller who can't see the case learns nothing from the header (T7).
    const refused = await deps.sql.begin((tx) => mayAtCase(deps, tx, request, caseId));
    if ("refusal" in refused) return problem(reply, refused.refusal, refused.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const photoIds = body.photo_upload_ids ?? [];
  return runCommand(
    deps,
    reply,
    buyerReceipt(deps, request, "addSupportCaseMessage", caseId, key),
    async (tx): Promise<Outcome> => {
      const first = await mayAtCase(deps, tx, request, caseId);
      if ("refusal" in first) return first;
      const locked = await lockCaseAndOrder(tx, caseId);
      if (locked === undefined) throw new Error("support-cases: a case went missing");
      await lockMyUploads(tx, first.person.userId, photoIds);
      const who = await mayAtCase(deps, tx, request, caseId);
      if ("refusal" in who) return who;
      const { now } = who;
      const evidence = await evidenceRefused(tx, who, photoIds);
      if (evidence.refused) return evidence.refused;
      if (!evidence.ready) return NOT_READY;
      if (locked.state === "resolved") return { refusal: "STATE_CONFLICT" };
      const text = body.text ?? null;
      const position = await addEvent(
        tx,
        caseId,
        { kind: text === null ? "evidence_added" : "buyer_message", text, photos: photoIds.length, operatorId: null },
        now,
      );
      await attachEvidence(tx, caseId, photoIds, position, now);
      const version = await bumpCase(tx, caseId, now);
      await outbox(tx, {
        type: "support_case.updated",
        aggregateType: "support_case",
        aggregateId: caseId,
        aggregateVersion: version,
        requestId: request.id,
        now,
        payload: { case_id: caseId },
      });
      const value = await buyerCase(tx, caseId, now);
      return { ok: { status: 201, audience: "self", schema: "SupportCase", value, now } };
    },
    finishCase(deps),
  );
}

/**
 * Contests a resolution once (appealSupportCase; B30 / Recours; spec §17; FQ72), as one command (T54): the
 * policy holding nothing; the case `FOR UPDATE`, then what it's about, as when it was opened; the policy again with the
 * clock after them (T1); a case not resolved, or appealed before, or one whose subject has another that goes on in its
 * place (`anotherGoesOn`: add to that one), STATE_CONFLICT. The case reads appealed until an admin answers; nothing done
 * is undone. A sale found supplied as agreed is looked at again: its shop reads that, not why, and its money is held again
 * if the case still counts for it (./side-state.ts; FQ128, FQ145).
 */
export async function appealSupportCase(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const body = request.body as { readonly statement: string };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin((tx) => mayAtCase(deps, tx, request, caseId));
    if ("refusal" in refused) return problem(reply, refused.refusal, refused.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  return runCommand(
    deps,
    reply,
    buyerReceipt(deps, request, "appealSupportCase", caseId, key),
    async (tx): Promise<Outcome> => {
      const first = await mayAtCase(deps, tx, request, caseId);
      if ("refusal" in first) return first;
      const locked = await lockCaseAndOrder(tx, caseId);
      if (locked === undefined) throw new Error("support-cases: a case went missing");
      await lockSubject(tx, await subjectAt(tx, caseId));
      const who = await mayAtCase(deps, tx, request, caseId);
      if ("refusal" in who) return who;
      const { now } = who;
      const [row] = await tx<{ state: CaseState; appealed: boolean; another: boolean }[]>`
        SELECT c.state, c.appealed_at IS NOT NULL AS appealed, ${anotherGoesOn(tx)} AS another
        FROM app.support_case c WHERE c.id = ${caseId}
      `;
      if (row?.state !== "resolved" || row.appealed || row.another) return { refusal: "STATE_CONFLICT" };
      await addEvent(tx, caseId, { kind: "appealed", text: body.statement, photos: 0, operatorId: null }, now);
      const version = await bumpCase(
        tx,
        caseId,
        now,
        tx`state = 'appealed', appeal_statement = ${body.statement}, appealed_at = ${pgInstant(now.epochMicroseconds)}`,
      );
      if (locked.decision === "supplied_as_agreed") {
        const side = await sideOf(tx, caseId);
        if (side === undefined) throw new Error("support-cases: a decision without its shop's side");
        await reopenSide(tx, side, request.id, now);
      }
      await outbox(tx, {
        type: "support_case.appealed",
        aggregateType: "support_case",
        aggregateId: caseId,
        aggregateVersion: version,
        requestId: request.id,
        now,
        payload: { case_id: caseId },
      });
      const value = await buyerCase(tx, caseId, now);
      return { ok: { status: 201, audience: "self", schema: "SupportCase", value, now } };
    },
    finishCase(deps),
  );
}
