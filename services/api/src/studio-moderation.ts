// Studio's reported reviews and messages, slice 8's part 3 (the contract's listStudioReviewReports,
// getStudioReviewReport, decideStudioReviewReport, listStudioMessageReports and decideStudioMessageReport;
// S04; spec §19, §20; FQ44, FQ71, FQ91; T7, T9, T13, T46, T54; docs/plans/stage-2-support.md section 4), and
// part 4's getStudioMessageReport, which the web lane asked for so a reported message has a page of its own; and
// the reported details of a shop's own on a product (listStudioDetailsReports, getStudioDetailsReport,
// getStudioDetailsRecording and decideStudioDetailsReport; ADR-092; docs/plans/stage-6-shop-details.md).
//
// Support and admin read what a branch reported of a review (its ratings, text, month and response, never its
// buyer, its purchase or its instant: FQ44) and what a thread's side reported of the other's message (the
// snapshot taken when it was reported, which side wrote it and which reported it, never an account or the rest
// of the thread), with the reporter's note and the decision once made. Only an admin decides (FQ71): keep it,
// or hide it, with a reason. A hidden review leaves every public read (./storefront.ts reads only those shown)
// and its branch's read loses its text (./review-reads.ts `branchReviewOf`, FQ91); a hidden message reads empty
// for both sides (./threads.ts `messageOf`), and its send's receipt keeps it no more; a shop's hidden details leave
// its price, its offers and its recording's address (./product-details.ts, ./authz/shop-details.ts), with every other
// set of that product there that has the same recording or the same note. Finance has nothing here
// (spec §32's least privilege): `decide`'s `studio.call` refuses it before anything is looked up.
//
// Locks (T24, ADR-059): a review's decision takes the review's purchase first, as every write on a review does
// (ADR-042's purchase; ./reviews.ts), then the report; a message's decision takes the message (new in T24's
// order, after the offer), which a report takes `FOR SHARE` (./threads.ts `reportThreadMessage`), then its
// reports; the decision on a shop's details takes the product as its save does, the variant shared, then the branch's
// registrations of it whole, by id, then the details, by id, which a report of them takes too (./shop-details.ts), then
// their reports. A hiding then rewrites another caller's committed receipt, last of all. The clock after them (T1).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { photosMoved } from "./branch-photo-jobs.ts";
import { audit, idempotencyKey, outbox, requestHash, runCommand, type Outcome, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import { versionOf } from "./catalog-entries.ts";
import { photoList, signPrivatePhotos, type PhotoFacts } from "./photos.ts";
import { photosWith, secondsOf } from "./product-details.ts";
import { branchOf } from "./reservations.ts";
import { send } from "./respond.ts";
import { sendRecording } from "./shop-details.ts";
import { lockVariants } from "./stock-ledger.ts";
import { studioActor } from "./studio-verification.ts";
import { operatorOf } from "./operators.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

type Verdict = "kept" | "hidden";

interface Decided {
  readonly outcome: Verdict | null;
  readonly decision_reason: string | null;
  readonly decided_by: string | null;
  readonly decider_name: string | null;
  readonly decided_us: string | null;
}

interface Branched {
  readonly branch_id: string;
  readonly merchant_id: string;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
}

const us = (tx: postgres.TransactionSql, column: postgres.PendingQuery<postgres.Row[]>) =>
  tx`(EXTRACT(EPOCH FROM ${column}) * 1000000)::int8::text`;

const instant = (micros: string) => contractInstant(fromMicros(micros) ?? 0n);

/** The decision columns of a report `x`, and the operator who made it (`o`, left joined). */
const decidedColumns = (tx: postgres.TransactionSql) =>
  tx`x.outcome, x.decision_reason, x.decided_by, o.display_name AS decider_name,
     ${us(tx, tx`x.decided_at`)} AS decided_us`;

/** The contract's StudioReportState and StudioReportDecision of a report. */
function decisionOf(row: Decided): { state: "open" | "decided"; decision?: Record<string, unknown> } {
  if (row.outcome === null || row.decision_reason === null || row.decided_by === null || row.decided_us === null) {
    return { state: "open" };
  }
  return {
    state: "decided",
    decision: {
      outcome: row.outcome,
      reason: row.decision_reason,
      by: operatorOf(row.decided_by, row.decider_name),
      decided_at: instant(row.decided_us),
    },
  };
}

/** A queue's order on the report `x`: those not decided first, then the oldest received, then id. */
const QUEUE_ORDER = (tx: postgres.TransactionSql) => tx`
  (CASE WHEN x.decided_at IS NULL THEN 0 ELSE 1 END), (EXTRACT(EPOCH FROM x.created_at) * 1000000)::int8,
  x.id COLLATE "C"`;

/**
 * A queue's cursor: the last report served and whether it was open then (`o.` or `d.` before its id), so a
 * decision between two pages, of that report or of another of its message's, never moves the page's place and
 * skips the open ones after it. The contract's cursor is opaque.
 */
const cursorOf = (row: { readonly id: string; readonly decided_us: string | null }) =>
  `${row.decided_us === null ? "o" : "d"}.${row.id}`;

/** What a report is of: a review, a message, or a shop's details. */
type ReportTable = "review_report" | "thread_message_report" | "product_details_report";

const reportsIn = (tx: postgres.TransactionSql, table: ReportTable) =>
  table === "review_report"
    ? tx`app.review_report`
    : table === "thread_message_report"
      ? tx`app.thread_message_report`
      : tx`app.product_details_report`;

/**
 * The reports after `cursor` in `table`'s queue (QUEUE_ORDER, on the report `x`), as a fragment in an object
 * (a fragment is a query, which an async function's return would run), or `invalid` for a cursor that isn't
 * one of `cursorOf`'s naming a report there.
 */
async function afterCursor(
  tx: postgres.TransactionSql,
  table: ReportTable,
  cursor: string | undefined,
): Promise<{ readonly after: postgres.PendingQuery<postgres.Row[]> } | { readonly invalid: "cursor" }> {
  if (cursor === undefined) return { after: tx`true` };
  const parsed = /^([od])\.(.+)$/u.exec(cursor);
  const id = parsed?.[2];
  if (parsed === null || id === undefined || !ID.test(id)) return { invalid: "cursor" };
  const [from] = await tx<{ received_us: string }[]>`
    SELECT ${us(tx, tx`created_at`)} AS received_us FROM ${reportsIn(tx, table)} WHERE id = ${id}
  `;
  if (from === undefined) return { invalid: "cursor" };
  return {
    after: tx`(${QUEUE_ORDER(tx)}) > (${parsed[1] === "o" ? 0 : 1}::int4, ${from.received_us}::int8, ${id}::text COLLATE "C")`,
  };
}

const stateIs = (tx: postgres.TransactionSql, state: string | undefined) =>
  state === undefined ? tx`true` : state === "open" ? tx`x.decided_at IS NULL` : tx`x.decided_at IS NOT NULL`;

// ---- Reviews.

interface ReviewReportRow extends Decided, Branched {
  readonly id: string;
  readonly review_id: string;
  readonly purchase_id: string;
  readonly price_compliance: number;
  readonly accuracy: number;
  readonly availability: number;
  readonly service: number;
  readonly collection: number;
  readonly text: string | null;
  readonly purchase_month: string;
  readonly response_text: string | null;
  readonly hidden: boolean;
  readonly reason: string;
  readonly note: string | null;
  readonly received_us: string;
}

/** The reports of reviews `rest` selects (a fragment after `WHERE`, on the report `x`, with order and limit). */
function reviewReportRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>) {
  return tx<ReviewReportRow[]>`
    SELECT x.id, x.review_id, v.purchase_id, v.price_compliance::int4 AS price_compliance,
           v.accuracy::int4 AS accuracy, v.availability::int4 AS availability, v.service::int4 AS service,
           v.collection::int4 AS collection, v.text, v.purchase_month, rr.text AS response_text,
           v.hidden_at IS NOT NULL AS hidden, x.reason, x.note, ${us(tx, tx`x.created_at`)} AS received_us,
           ${decidedColumns(tx)},
           b.id AS branch_id, b.merchant_id, b.name AS branch_name, z.id AS zone_id, z.name AS zone_name
    FROM app.review_report x
    JOIN app.review v ON v.id = x.review_id
    LEFT JOIN app.review_response rr ON rr.review_id = v.id
    JOIN app.branch b ON b.id = x.branch_id
    JOIN app.zone z ON z.id = b.zone_id
    LEFT JOIN app.app_user o ON o.id = x.decided_by
    WHERE ${rest}
  `;
}

/** The contract's StudioReviewReport: never the buyer, the purchase or the review's instant (FQ44). */
function reviewReportOf(row: ReviewReportRow): Record<string, unknown> {
  const { state, decision } = decisionOf(row);
  return {
    id: row.id,
    state,
    review_id: row.review_id,
    branch: branchOf(row),
    price_compliance: row.price_compliance,
    accuracy: row.accuracy,
    availability: row.availability,
    service: row.service,
    collection: row.collection,
    ...(row.text === null ? {} : { text: row.text }),
    purchase_month: row.purchase_month,
    ...(row.response_text === null ? {} : { response: row.response_text }),
    hidden: row.hidden,
    reason: row.reason,
    ...(row.note === null ? {} : { note: row.note }),
    received_at: instant(row.received_us),
    ...(decision === undefined ? {} : { decision }),
  };
}

async function reviewReport(tx: postgres.TransactionSql, reportId: string): Promise<ReviewReportRow | undefined> {
  const [row] = await reviewReportRows(tx, tx`x.id = ${reportId}`);
  return row;
}

/**
 * S04 / Avis signalés (listStudioReviewReports), for support and admin: the reports not decided first, then the
 * decided ones, each the oldest received first, then id; one state's or one branch's when asked. The cursor is
 * a report.
 */
export async function listStudioReviewReports(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { state?: string; branch_id?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioReviewReports", now);
    if ("refusal" in operator) return operator;
    const order = QUEUE_ORDER(tx);
    const cursor = await afterCursor(tx, "review_report", query.cursor);
    if ("invalid" in cursor) return cursor;
    const { after } = cursor;
    const rows = await reviewReportRows(
      tx,
      tx`${stateIs(tx, query.state)}
         AND (${query.branch_id ?? null}::text IS NULL OR x.branch_id = ${query.branch_id ?? null})
         AND ${after} ORDER BY ${order} LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map(reviewReportOf),
        ...(last === undefined ? {} : { next_cursor: cursorOf(last) }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioReviewReportPage", answer.page);
}

/** S04 / Avis signalé (getStudioReviewReport), for support and admin; a guessed report NOT_FOUND (T7). */
export async function getStudioReviewReport(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { report_id: reportId } = request.params as { report_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "getStudioReviewReport", now);
    if ("refusal" in operator) return operator;
    const row = await reviewReport(tx, reportId);
    return row === undefined ? { refusal: "NOT_FOUND" as const } : { value: reviewReportOf(row) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioReviewReport", answer.value);
}

// ---- A decision's receipt.

/** The policy, then the report (NOT_FOUND if there's none, T7): what a decision and its retry ask first. */
function decisionRefusal(
  deps: Deps,
  request: FastifyRequest,
  operationId: string,
  table: ReportTable,
  reportId: string,
) {
  return async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const operator = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const [found] = await tx`SELECT 1 FROM ${reportsIn(tx, table)} WHERE id = ${reportId}`;
    return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
}

/** The receipt of a decision, or the refusal to answer at once when there's no key. */
async function decisionReceipt(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: string,
  table: ReportTable,
  reportId: string,
) {
  const refusal = decisionRefusal(deps, request, operationId, table, reportId);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(refusal);
    if (refused) return { answered: await problem(reply, refused.refusal) };
    return { answered: await problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" }) };
  }
  const actor = request.authenticated?.actor;
  return {
    receipt: {
      callerId: actor?.kind === "studio" ? actor.userId : "",
      operationId,
      key,
      hash: requestHash(request.method, request.url, request.body),
      mayReplay: refusal,
    },
  };
}

/**
 * Keeps or hides a reported review (decideStudioReviewReport; spec §20), an admin's, as one command (T54): the
 * receipt; the policy before anything is looked up; the review's purchase `FOR NO KEY UPDATE`, then the report
 * `FOR UPDATE` (NOT_FOUND if there's none); the clock and the policy after them (T1); a report already decided
 * STATE_CONFLICT. Hidden: the review hidden with the reason, so it leaves W03, B31 and the averages; the
 * branch's response receipt loses the review's text (FQ91; `rewriteAnswers`); `review.hidden` with the review
 * and its branch (T46). Kept: nothing else changes. Either way the report
 * decided whole and the audit row with the reason. A retry with the key answers the decision it made, to an
 * admin.
 */
export async function decideStudioReviewReport(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { report_id: reportId } = request.params as { report_id: string };
  const body = request.body as { outcome: Verdict; reason: string };
  const operationId = "decideStudioReviewReport";
  const prepared = await decisionReceipt(deps, request, reply, operationId, "review_report", reportId);
  if ("answered" in prepared) return prepared.answered;
  return runCommand(deps, reply, prepared.receipt, async (tx): Promise<Outcome> => {
    const first = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const [named] = await tx<{ purchase_id: string; review_id: string; branch_id: string }[]>`
      SELECT v.purchase_id, v.id AS review_id, v.branch_id
      FROM app.review_report x JOIN app.review v ON v.id = x.review_id
      WHERE x.id = ${reportId}
    `;
    if (named === undefined) return { refusal: "NOT_FOUND" };
    await tx`SELECT 1 FROM app.purchase WHERE id = ${named.purchase_id} FOR NO KEY UPDATE`;
    const [report] = await tx<{ decided: boolean }[]>`
      SELECT decided_at IS NOT NULL AS decided FROM app.review_report WHERE id = ${reportId} FOR UPDATE
    `;
    if (report === undefined) throw new Error("studio-moderation: a report went missing under its lock");
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    if (report.decided) return { refusal: "STATE_CONFLICT" };
    const at = pgInstant(now.epochMicroseconds);
    if (body.outcome === "hidden") {
      // A report not decided is of a review still shown: a hidden one takes none (0034's check).
      const hidden = await tx`
        UPDATE app.review SET hidden_at = ${at}, hidden_reason = ${body.reason}
        WHERE id = ${named.review_id} AND hidden_at IS NULL
      `;
      if (hidden.count !== 1) throw new Error("studio-moderation: a reported review was hidden already");
      // The branch's response kept its receipt, the review as the branch read it then: without its text now
      // (FQ91), as respondToReview's retry answers it (./reviews.ts `hiddenSince`).
      await rewriteAnswers(
        tx,
        "respondToReview",
        tx`r.caller_id IN (SELECT p.user_id FROM app.review_response p WHERE p.review_id = ${named.review_id})
           AND (r.answer::jsonb ->> 'id') = ${named.review_id}`,
        (answer) => ({
          ...Object.fromEntries(Object.entries(answer).filter(([name]) => name !== "text")),
          hidden: true,
        }),
      );
      await outbox(tx, {
        type: "review.hidden",
        aggregateType: "review",
        aggregateId: named.review_id,
        aggregateVersion: 1,
        requestId: request.id,
        now,
        payload: { review_id: named.review_id, branch_id: named.branch_id },
      });
    }
    await tx`
      UPDATE app.review_report
      SET decided_at = ${at}, outcome = ${body.outcome}, decision_reason = ${body.reason},
          decided_by = ${operator.userId}
      WHERE id = ${reportId}
    `;
    await audit(tx, {
      actorId: operator.userId,
      action: body.outcome === "hidden" ? "review_report.hide" : "review_report.keep",
      targetType: "review_report",
      targetId: reportId,
      reason: body.reason,
      requestId: request.id,
      now,
    });
    const row = await reviewReport(tx, reportId);
    if (row === undefined) throw new Error("studio-moderation: a report went missing in its own transaction");
    return { ok: { status: 201, audience: "studio", schema: "StudioReviewReport", value: reviewReportOf(row), now } };
  });
}

// ---- Messages.

interface MessageReportRow extends Decided, Branched {
  readonly id: string;
  readonly message_id: string;
  readonly thread_id: string;
  readonly author: "buyer" | "branch";
  readonly body: string;
  readonly sent_us: string;
  readonly reported_by: "buyer" | "branch";
  readonly reason: string;
  readonly note: string | null;
  readonly received_us: string;
}

/** The reports of messages `rest` selects (a fragment after `WHERE`, on the report `x`, with order and limit). */
function messageReportRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>) {
  return tx<MessageReportRow[]>`
    SELECT x.id, x.message_id, x.thread_id, m.author, x.body, ${us(tx, tx`m.sent_at`)} AS sent_us, x.reported_by,
           x.reason, x.note, ${us(tx, tx`x.created_at`)} AS received_us, ${decidedColumns(tx)},
           b.id AS branch_id, b.merchant_id, b.name AS branch_name, z.id AS zone_id, z.name AS zone_name
    FROM app.thread_message_report x
    JOIN app.thread_message m ON m.id = x.message_id
    JOIN app.thread t ON t.id = x.thread_id
    JOIN app.branch b ON b.id = t.branch_id
    JOIN app.zone z ON z.id = b.zone_id
    LEFT JOIN app.app_user o ON o.id = x.decided_by
    WHERE ${rest}
  `;
}

/** The contract's StudioMessageReport: the snapshot, the sides, never an account or the rest of the thread. */
function messageReportOf(row: MessageReportRow): Record<string, unknown> {
  const { state, decision } = decisionOf(row);
  return {
    id: row.id,
    state,
    message_id: row.message_id,
    thread_id: row.thread_id,
    branch: branchOf(row),
    author: row.author,
    body: row.body,
    sent_at: instant(row.sent_us),
    reported_by: row.reported_by,
    reason: row.reason,
    ...(row.note === null ? {} : { note: row.note }),
    received_at: instant(row.received_us),
    ...(decision === undefined ? {} : { decision }),
  };
}

/**
 * Reported messages (listStudioMessageReports; spec §19), for support and admin: those not decided first, then
 * the decided ones, each the oldest received first, then id; one state's when asked. The cursor is a report.
 */
export async function listStudioMessageReports(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { state?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioMessageReports", now);
    if ("refusal" in operator) return operator;
    const order = QUEUE_ORDER(tx);
    const cursor = await afterCursor(tx, "thread_message_report", query.cursor);
    if ("invalid" in cursor) return cursor;
    const { after } = cursor;
    const rows = await messageReportRows(
      tx,
      tx`${stateIs(tx, query.state)} AND ${after} ORDER BY ${order} LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map(messageReportOf),
        ...(last === undefined ? {} : { next_cursor: cursorOf(last) }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioMessageReportPage", answer.page);
}

/**
 * S04 / Message signalé (getStudioMessageReport), for support and admin: the report as the queue lists it
 * (`messageReportOf`); a guessed report NOT_FOUND (T7). Finance is refused by the policy before anything is
 * looked up.
 */
export async function getStudioMessageReport(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { report_id: reportId } = request.params as { report_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "getStudioMessageReport", now);
    if ("refusal" in operator) return operator;
    const [row] = await messageReportRows(tx, tx`x.id = ${reportId}`);
    return row === undefined ? { refusal: "NOT_FOUND" as const } : { value: messageReportOf(row) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioMessageReport", answer.value);
}

/**
 * Rewrites the stored answers (./command.ts) of `operation` that `where` names, each under its row's lock, as
 * `change` returns it: parsed and written back by `JSON.stringify`, its fields in their order, so the receipt
 * stays the answer `finish` reads on a retry (T54). The request's hash stays: only a retry under that key
 * compares it. After the hidden row's lock, in ADR-059's order.
 */
async function rewriteAnswers(
  tx: postgres.TransactionSql,
  operation: "sendThreadMessage" | "respondToReview",
  where: postgres.PendingQuery<postgres.Row[]>,
  change: (answer: Readonly<Record<string, unknown>>) => Record<string, unknown>,
): Promise<void> {
  const stored = await tx<{ caller_id: string; idempotency_key: string; answer: string }[]>`
    SELECT r.caller_id, r.idempotency_key::text AS idempotency_key, r.answer FROM app.idempotency_record r
    WHERE r.operation_id = ${operation} AND r.answer IS NOT NULL AND ${where}
    ORDER BY r.caller_id COLLATE "C", r.idempotency_key
    FOR UPDATE OF r
  `;
  for (const row of stored) {
    const answer = JSON.parse(row.answer) as Readonly<Record<string, unknown>>;
    await tx`
      UPDATE app.idempotency_record SET answer = ${JSON.stringify(change(answer))}
      WHERE caller_id = ${row.caller_id} AND operation_id = ${operation}
        AND idempotency_key = ${row.idempotency_key}::uuid
    `;
  }
}

/**
 * Hides a message for both sides: `hidden_at`, once (0026), and its send's receipt (the author's
 * sendThreadMessage under the message's delivery id, ./command.ts) keeps its answer with the body emptied, so
 * a retry, which `hiddenSince` already answers empty, finds no copy of the text either (the journal's follow-up
 * from PR #158).
 */
async function hideMessage(
  tx: postgres.TransactionSql,
  message: { readonly id: string; readonly sent_by: string; readonly delivery_id: string },
  at: string,
): Promise<void> {
  const hidden = await tx`
    UPDATE app.thread_message SET hidden_at = ${at} WHERE id = ${message.id} AND hidden_at IS NULL
  `;
  if (hidden.count !== 1) throw new Error("studio-moderation: a reported message was hidden already");
  await rewriteAnswers(
    tx,
    "sendThreadMessage",
    tx`r.caller_id = ${message.sent_by} AND r.idempotency_key::text = ${message.delivery_id}`,
    (answer) => ({ ...answer, body: "", hidden: true }),
  );
}

/**
 * Keeps or hides a reported message (decideStudioMessageReport; spec §19), an admin's, as one command (T54):
 * the receipt; the policy before anything is looked up; the message `FOR NO KEY UPDATE` (NOT_FOUND if the
 * report is none); the clock and the policy after it (T1); the named report already decided STATE_CONFLICT.
 * Studio decides the message: every report of it not decided is decided with this one, the same way. Hidden:
 * `hideMessage`, then `thread.message_hidden` with the thread and the message (T46). Either way an audit row
 * with the reason for each report decided. A retry with the key answers the decision it made, to an admin.
 */
export async function decideStudioMessageReport(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { report_id: reportId } = request.params as { report_id: string };
  const body = request.body as { outcome: Verdict; reason: string };
  const operationId = "decideStudioMessageReport";
  const prepared = await decisionReceipt(deps, request, reply, operationId, "thread_message_report", reportId);
  if ("answered" in prepared) return prepared.answered;
  return runCommand(deps, reply, prepared.receipt, async (tx): Promise<Outcome> => {
    const first = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const [named] = await tx<{ message_id: string }[]>`
      SELECT message_id FROM app.thread_message_report WHERE id = ${reportId}
    `;
    if (named === undefined) return { refusal: "NOT_FOUND" };
    const [message] = await tx<{ id: string; thread_id: string; sent_by: string; delivery_id: string }[]>`
      SELECT id, thread_id, sent_by, delivery_id FROM app.thread_message WHERE id = ${named.message_id}
      FOR NO KEY UPDATE
    `;
    if (message === undefined) throw new Error("studio-moderation: a reported message went missing");
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    const [report] = await tx<{ decided: boolean }[]>`
      SELECT decided_at IS NOT NULL AS decided FROM app.thread_message_report WHERE id = ${reportId}
    `;
    if (report === undefined) throw new Error("studio-moderation: a report went missing under its message's lock");
    if (report.decided) return { refusal: "STATE_CONFLICT" };
    const at = pgInstant(now.epochMicroseconds);
    if (body.outcome === "hidden") {
      await hideMessage(tx, message, at);
      await outbox(tx, {
        type: "thread.message_hidden",
        aggregateType: "thread",
        aggregateId: message.thread_id,
        aggregateVersion: 1,
        requestId: request.id,
        now,
        payload: { thread_id: message.thread_id, message_id: message.id },
      });
    }
    const decided = await tx<{ id: string }[]>`
      UPDATE app.thread_message_report
      SET decided_at = ${at}, outcome = ${body.outcome}, decision_reason = ${body.reason},
          decided_by = ${operator.userId}
      WHERE message_id = ${message.id} AND decided_at IS NULL
      RETURNING id
    `;
    for (const { id } of [...decided].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      await audit(tx, {
        actorId: operator.userId,
        action: body.outcome === "hidden" ? "message_report.hide" : "message_report.keep",
        targetType: "thread_message_report",
        targetId: id,
        reason: body.reason,
        requestId: request.id,
        now,
      });
    }
    const [row] = await messageReportRows(tx, tx`x.id = ${reportId}`);
    if (row === undefined) throw new Error("studio-moderation: a report went missing in its own transaction");
    return {
      ok: { status: 201, audience: "studio", schema: "StudioMessageReport", value: messageReportOf(row), now },
    };
  });
}

// ---- A shop's own details on a product, or its presentation: what it says of itself on its page (ADR-092, ADR-099).

interface DetailsReportRow extends Decided, Branched {
  readonly id: string;
  readonly details_id: string;
  /** The product they're on; neither for a presentation. */
  readonly variant_id: string | null;
  readonly title: string | null;
  readonly shop_note: string | null;
  readonly sound_ms: number | null;
  readonly photos: readonly PhotoFacts[];
  readonly saved_us: string;
  readonly shown: boolean;
  readonly hidden: boolean;
  readonly reason: string;
  readonly note: string | null;
  readonly received_us: string;
}

/** The reports of shops' details `rest` selects (a fragment after `WHERE`, on the report `x`, with order and limit). */
function detailsReportRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>) {
  return tx<DetailsReportRow[]>`
    SELECT x.id, x.details_id, p.variant_id, published.version OPERATOR(pg_catalog.->>) 'title' AS title,
           d.note AS shop_note, u.sound_ms, ${photosWith(tx, tx`d.id`)} AS photos, ${us(tx, tx`d.saved_at`)} AS saved_us,
           d.ended_at IS NULL AS shown,
           d.hidden_at IS NOT NULL AS hidden, x.reason, x.note, ${us(tx, tx`x.created_at`)} AS received_us,
           ${decidedColumns(tx)},
           b.id AS branch_id, b.merchant_id, b.name AS branch_name, z.id AS zone_id, z.name AS zone_name
    FROM app.product_details_report x
    JOIN app.product_details d ON d.id = x.details_id
    LEFT JOIN app.branch_product p ON p.id = d.registration_id
    LEFT JOIN LATERAL (${versionOf(tx, tx`p.variant_id`, "published")}) published ON true
    JOIN app.branch b ON b.id = COALESCE(d.branch_id, p.branch_id)
    JOIN app.zone z ON z.id = b.zone_id
    LEFT JOIN app.upload u ON u.id = d.upload_id
    LEFT JOIN app.app_user o ON o.id = x.decided_by
    WHERE ${rest}
  `;
}

/**
 * The contract's StudioDetailsReport: never who reported, nor who at the shop saved them (T13). The shop's photos of it
 * (ADR-104) are named here, and signed for the operator once the transaction is over (T14, T24).
 */
function detailsReportOf(row: DetailsReportRow): Record<string, unknown> {
  const { state, decision } = decisionOf(row);
  return {
    id: row.id,
    state,
    details_id: row.details_id,
    branch: branchOf(row),
    ...(row.variant_id === null || row.title === null ? {} : { variant: { id: row.variant_id, title: row.title } }),
    ...(row.shop_note === null ? {} : { shop_note: row.shop_note }),
    ...(row.sound_ms === null ? {} : { voice: { seconds: secondsOf(row.sound_ms) } }),
    ...(row.photos.length === 0 ? {} : { photos: row.photos.map(({ id }) => ({ id })) }),
    saved_at: instant(row.saved_us),
    shown: row.shown,
    hidden: row.hidden,
    reason: row.reason,
    ...(row.note === null ? {} : { note: row.note }),
    received_at: instant(row.received_us),
    ...(decision === undefined ? {} : { decision }),
  };
}

/** A report's photos, as `detailsReportOf` names them. */
const photosOf = (report: Readonly<Record<string, unknown>>) => photoList(report["photos"]);

/**
 * Reported details (listStudioDetailsReports; S04), for support and admin, in the reviews' and messages' order; one
 * state's when asked. The cursor is a report.
 */
export async function listStudioDetailsReports(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { state?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioDetailsReports", now);
    if ("refusal" in operator) return operator;
    const order = QUEUE_ORDER(tx);
    const cursor = await afterCursor(tx, "product_details_report", query.cursor);
    if ("invalid" in cursor) return cursor;
    const { after } = cursor;
    const rows = await detailsReportRows(
      tx,
      tx`${stateIs(tx, query.state)} AND ${after} ORDER BY ${order} LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map(detailsReportOf),
        ...(last === undefined ? {} : { next_cursor: cursorOf(last) }),
        server_time: contractInstant(now.epochMicroseconds),
      },
      now,
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  await signPrivatePhotos(deps, answer.page.items.flatMap(photosOf), answer.now);
  return send(reply, 200, "studio", "StudioDetailsReportPage", answer.page);
}

/** One report of a shop's details (getStudioDetailsReport), for support and admin; a guessed one NOT_FOUND (T7). */
export async function getStudioDetailsReport(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { report_id: reportId } = request.params as { report_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "getStudioDetailsReport", now);
    if ("refusal" in operator) return operator;
    const [row] = await detailsReportRows(tx, tx`x.id = ${reportId}`);
    return row === undefined ? { refusal: "NOT_FOUND" as const } : { value: detailsReportOf(row), now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  await signPrivatePhotos(deps, photosOf(answer.value), answer.now);
  return send(reply, 200, "studio", "StudioDetailsReport", answer.value);
}

/**
 * The address of the reported details' recording, for support and admin (getStudioDetailsRecording; T14), hidden ones
 * included: what was reported is judged on what was heard. Without a recording, or a report, NOT_FOUND.
 */
export async function getStudioDetailsRecording(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { report_id: reportId } = request.params as { report_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "getStudioDetailsRecording", now);
    if ("refusal" in operator) return operator;
    const [row] = await tx<{ upload_id: string; sound_ms: number }[]>`
      SELECT u.id AS upload_id, u.sound_ms FROM app.product_details_report x
      JOIN app.product_details d ON d.id = x.details_id
      JOIN app.upload u ON u.id = d.upload_id
      WHERE x.id = ${reportId}
    `;
    return row === undefined
      ? { refusal: "NOT_FOUND" as const }
      : { sound: { uploadId: row.upload_id, ms: row.sound_ms }, now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return sendRecording(deps, reply, "studio", answer.sound, answer.now);
}

/** What a decision on a report of a shop's details is about: the product at the branch, or the branch, and what they say. */
interface Reported {
  readonly details_id: string;
  readonly branch_id: string;
  /** Null for a presentation. */
  readonly variant_id: string | null;
  readonly note: string | null;
  readonly upload_id: string | null;
}

/**
 * The sets a decision on `reported` is about: it, and every other of that product at that branch, or of the branch's
 * presentations, that has the same recording, one of the same photos, or the same note word for word.
 */
const alike = (tx: postgres.TransactionSql, reported: Reported) => tx`
  (d.id = ${reported.details_id} OR d.upload_id = ${reported.upload_id} OR d.note = ${reported.note}
   OR EXISTS (SELECT 1 FROM app.product_photo x JOIN app.product_photo y ON y.upload_id = x.upload_id
              WHERE x.details_id = d.id AND y.details_id = ${reported.details_id}))
  AND ${
    reported.variant_id === null
      ? tx`d.branch_id = ${reported.branch_id}`
      : tx`d.registration_id IN (SELECT p.id FROM app.branch_product p
                                 WHERE p.branch_id = ${reported.branch_id} AND p.variant_id = ${reported.variant_id})`
  }`;

/**
 * Hides the reported details with every other set `alike`: the shop may have changed the rest since, and an offer may
 * have been sent with either. A recording or a photo Studio didn't judge, in a set hidden for its words, stays where
 * another set has it. A product whose own set is among them moves on a version, so a page read before can't save over it; one Studio
 * archived takes no save, and keeps its version. A branch whose own presentation is among them moves on a version too.
 * The registrations, or the branch, are held (every save takes them), so none is missed.
 */
async function hideDetails(
  tx: postgres.TransactionSql,
  reported: Reported,
  at: string,
): Promise<{ readonly id: string; readonly registration_id: string | null }[]> {
  const rows = await tx<{ id: string; registration_id: string | null; current: boolean }[]>`
    SELECT d.id, d.registration_id, d.ended_at IS NULL AS current
    FROM app.product_details d
    WHERE ${alike(tx, reported)} AND d.hidden_at IS NULL
    ORDER BY d.id COLLATE "C"
    FOR NO KEY UPDATE OF d
  `;
  const ids = rows.map((row) => row.id);
  if (!ids.includes(reported.details_id)) throw new Error("studio-moderation: reported details were hidden already");
  await tx`UPDATE app.product_details SET hidden_at = GREATEST(${at}::timestamptz, saved_at) WHERE id = ANY(${ids})`;
  const current = rows.filter((row) => row.current);
  if (current.some((row) => row.registration_id === null))
    await tx`
      UPDATE app.branch SET version = version + 1, updated_at = GREATEST(${at}::timestamptz, updated_at)
      WHERE id = ${reported.branch_id}
    `;
  await tx`
    UPDATE app.branch_product p SET version = p.version + 1, updated_at = GREATEST(${at}::timestamptz, p.updated_at)
    WHERE p.id = ANY(${current.map((row) => row.registration_id)}) AND p.state <> 'removed'
      AND EXISTS (SELECT 1 FROM app.variant v WHERE v.id = p.variant_id AND v.status = 'active')
      AND EXISTS (SELECT 1 FROM app.catalog_entry e WHERE e.id = p.variant_id AND e.archived_at IS NULL)
  `;
  return rows;
}

/**
 * Keeps or hides a shop's reported details (decideStudioDetailsReport; ADR-092; spec §19), an admin's, as one command
 * (T54): the receipt; the policy before anything is looked up; the product's variant shared and the branch's
 * registrations of it, or for a presentation the branch, then every set of details this may hide, held, so that a report
 * of one of them came before or comes after; the clock and the policy after them (T1); a report already decided
 * STATE_CONFLICT.
 * Hidden: `hideDetails`, with `product_details.hidden` for each set, ids alone (T46), and their photos' public copies
 * for the worker to remove (ADR-104), the job rows last. Every report not decided of what this decides is decided with
 * it, the same way, each with an audit row and the reason. A retry with the key answers the
 * decision it made, to an admin.
 */
export async function decideStudioDetailsReport(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { report_id: reportId } = request.params as { report_id: string };
  const body = request.body as { outcome: Verdict; reason: string };
  const operationId = "decideStudioDetailsReport";
  const prepared = await decisionReceipt(deps, request, reply, operationId, "product_details_report", reportId);
  if ("answered" in prepared) return prepared.answered;
  const decided = async (tx: postgres.TransactionSql): Promise<Outcome> => {
    const first = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const named = async () => {
      const [row] = await tx<(Reported & { decided: boolean })[]>`
        SELECT d.id AS details_id, COALESCE(d.branch_id, p.branch_id) AS branch_id, p.variant_id, d.note, d.upload_id,
               x.decided_at IS NOT NULL AS decided
        FROM app.product_details_report x
        JOIN app.product_details d ON d.id = x.details_id
        LEFT JOIN app.branch_product p ON p.id = d.registration_id
        WHERE x.id = ${reportId}
      `;
      return row;
    };
    const seen = await named();
    if (seen === undefined) return { refusal: "NOT_FOUND" };
    if (seen.variant_id === null) await tx`SELECT 1 FROM app.branch WHERE id = ${seen.branch_id} FOR NO KEY UPDATE`;
    else {
      await lockVariants(tx, [seen.variant_id], "share");
      // By the details' own registration, so one a merge moved while this waited is held too.
      await tx`
        SELECT 1 FROM app.branch_product p
        WHERE p.branch_id = ${seen.branch_id}
          AND p.variant_id = (SELECT q.variant_id FROM app.branch_product q JOIN app.product_details d ON d.registration_id = q.id
                              WHERE d.id = ${seen.details_id})
        ORDER BY p.id COLLATE "C" FOR NO KEY UPDATE OF p
      `;
    }
    // Read again under those locks: where a merge moved the product, it's the one it moved to.
    const held = await named();
    if (held === undefined) throw new Error("studio-moderation: a report went missing under its shop's lock");
    await tx`SELECT 1 FROM app.product_details d WHERE ${alike(tx, held)} ORDER BY d.id COLLATE "C" FOR NO KEY UPDATE`;
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    const reported = await named();
    if (reported === undefined) throw new Error("studio-moderation: a report went missing under its details' lock");
    if (reported.decided) return { refusal: "STATE_CONFLICT" };
    const at = pgInstant(now.epochMicroseconds);
    const hidden = body.outcome === "hidden" ? await hideDetails(tx, reported, at) : [];
    const [one, ...others] = hidden.map((row) => ({
      type: "product_details.hidden" as const,
      aggregateType: "product_details" as const,
      aggregateId: row.id,
      aggregateVersion: 1,
      requestId: request.id,
      now,
      payload: {
        details_id: row.id,
        ...(row.registration_id === null ? {} : { registration_id: row.registration_id }),
        branch_id: reported.branch_id,
      },
    }));
    if (one !== undefined) await outbox(tx, one, ...others);
    const about = body.outcome === "hidden" ? hidden.map((row) => row.id) : [reported.details_id];
    const closed = await tx<{ id: string }[]>`
      UPDATE app.product_details_report
      SET decided_at = ${at}, outcome = ${body.outcome}, decision_reason = ${body.reason},
          decided_by = ${operator.userId}
      WHERE details_id = ANY(${about}) AND decided_at IS NULL
      RETURNING id
    `;
    for (const { id } of [...closed].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      await audit(tx, {
        actorId: operator.userId,
        action: body.outcome === "hidden" ? "details_report.hide" : "details_report.keep",
        targetType: "product_details_report",
        targetId: id,
        reason: body.reason,
        requestId: request.id,
        now,
      });
    }
    const products = new Set(hidden.flatMap((row) => row.registration_id ?? []));
    if (products.size > 0) await photosMoved(tx, { registrationIds: [...products] }, now);
    const [row] = await detailsReportRows(tx, tx`x.id = ${reportId}`);
    if (row === undefined) throw new Error("studio-moderation: a report went missing in its own transaction");
    return {
      ok: { status: 201, audience: "studio", schema: "StudioDetailsReport", value: detailsReportOf(row), now },
    };
  };
  // Signed after the commit, for a replay too: the receipt never keeps an address (T13, T14).
  return runCommand(deps, reply, prepared.receipt, decided, async (answer) => {
    const out = structuredClone(answer) as Record<string, unknown>;
    await signPrivatePhotos(deps, photosOf(out));
    return out;
  });
}
