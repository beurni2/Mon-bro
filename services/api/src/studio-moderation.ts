// Studio's reported reviews and messages, slice 8's part 3 (the contract's listStudioReviewReports,
// getStudioReviewReport, decideStudioReviewReport, listStudioMessageReports and decideStudioMessageReport;
// S04; spec §19, §20; FQ44, FQ71, FQ91; T7, T9, T13, T46, T54; docs/plans/stage-2-support.md section 4).
//
// Support and admin read what a branch reported of a review (its ratings, text, month and response, never its
// buyer, its purchase or its instant: FQ44) and what a thread's side reported of the other's message (the
// snapshot taken when it was reported, which side wrote it and which reported it, never an account or the rest
// of the thread), with the reporter's note and the decision once made. Only an admin decides (FQ71): keep it,
// or hide it, with a reason. A hidden review leaves every public read (./storefront.ts reads only those shown)
// and its branch's read loses its text (./review-reads.ts `branchReviewOf`, FQ91); a hidden message reads empty
// for both sides (./threads.ts `messageOf`), and its send's receipt keeps it no more. Finance has nothing here
// (spec §32's least privilege): `decide`'s `studio.call` refuses it before anything is looked up.
//
// Locks (T24; no new object in its order): a review's decision takes the review's purchase first, as every
// write on a review does (ADR-042's purchase; ./reviews.ts), then the report; a message's decision takes the
// message, which a report takes `FOR SHARE` (./threads.ts `reportThreadMessage`), then rewrites a committed
// receipt's answer, a row nothing locks after a message. The clock after them (T1).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { audit, idempotencyKey, outbox, requestHash, runCommand, type Outcome, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import { branchOf } from "./reservations.ts";
import { send } from "./respond.ts";
import { studioActor } from "./studio-verification.ts";
import { operatorOf } from "./support-cases.ts";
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
    let after: postgres.PendingQuery<postgres.Row[]> = tx`true`;
    if (query.cursor !== undefined) {
      if (!ID.test(query.cursor)) return { invalid: "cursor" };
      const [from] = await tx`SELECT 1 FROM app.review_report WHERE id = ${query.cursor}`;
      if (from === undefined) return { invalid: "cursor" };
      after = tx`(${order}) > (SELECT ${order} FROM app.review_report x WHERE x.id = ${query.cursor})`;
    }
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
        ...(last === undefined ? {} : { next_cursor: last.id }),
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
  table: "review_report" | "thread_message_report",
  reportId: string,
) {
  return async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const operator = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const [found] =
      table === "review_report"
        ? await tx`SELECT 1 FROM app.review_report WHERE id = ${reportId}`
        : await tx`SELECT 1 FROM app.thread_message_report WHERE id = ${reportId}`;
    return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
}

/** The receipt of a decision, or the refusal to answer at once when there's no key. */
async function decisionReceipt(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: string,
  table: "review_report" | "thread_message_report",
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
 * STATE_CONFLICT. Hidden: the review hidden with the reason, so it leaves W03, B31 and the averages, and
 * `review.hidden` with the review and its branch (T46). Kept: nothing else changes. Either way the report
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
    let after: postgres.PendingQuery<postgres.Row[]> = tx`true`;
    if (query.cursor !== undefined) {
      if (!ID.test(query.cursor)) return { invalid: "cursor" };
      const [from] = await tx`SELECT 1 FROM app.thread_message_report WHERE id = ${query.cursor}`;
      if (from === undefined) return { invalid: "cursor" };
      after = tx`(${order}) > (SELECT ${order} FROM app.thread_message_report x WHERE x.id = ${query.cursor})`;
    }
    const rows = await messageReportRows(
      tx,
      tx`${stateIs(tx, query.state)} AND ${after} ORDER BY ${order} LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map(messageReportOf),
        ...(last === undefined ? {} : { next_cursor: last.id }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioMessageReportPage", answer.page);
}

/**
 * Hides a message for both sides: `hidden_at`, once (0026), and its send's receipt (the author's
 * sendThreadMessage under the message's delivery id, ./command.ts) keeps its answer with the body emptied, so
 * a retry, which `hiddenSince` already answers empty, finds no copy of the text either (the journal's follow-up
 * from PR #158). The request's hash stays: only a retry under that key compares it (T54).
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
  await tx`
    UPDATE app.idempotency_record
    SET answer = (answer::jsonb || jsonb_build_object('body', '', 'hidden', true))::text
    WHERE caller_id = ${message.sent_by} AND operation_id = 'sendThreadMessage'
      AND idempotency_key = ${message.delivery_id}::uuid AND answer IS NOT NULL
  `;
}

/**
 * Keeps or hides a reported message (decideStudioMessageReport; spec §19), an admin's, as one command (T54):
 * the receipt; the policy before anything is looked up; the message `FOR NO KEY UPDATE` (NOT_FOUND if the
 * report is none); the clock and the policy after it (T1); the named report already decided STATE_CONFLICT.
 * Studio decides the message: every report of it not decided is decided with this one, the same way. Hidden:
 * `hideMessage`, then `thread.message_hidden` with the thread and the message (T46). Either way the audit row
 * with the reason, on the report named. A retry with the key answers the decision it made, to an admin.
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
    await tx`
      UPDATE app.thread_message_report
      SET decided_at = ${at}, outcome = ${body.outcome}, decision_reason = ${body.reason},
          decided_by = ${operator.userId}
      WHERE message_id = ${message.id} AND decided_at IS NULL
    `;
    await audit(tx, {
      actorId: operator.userId,
      action: body.outcome === "hidden" ? "message_report.hide" : "message_report.keep",
      targetType: "thread_message_report",
      targetId: reportId,
      reason: body.reason,
      requestId: request.id,
      now,
    });
    const [row] = await messageReportRows(tx, tx`x.id = ${reportId}`);
    if (row === undefined) throw new Error("studio-moderation: a report went missing in its own transaction");
    return {
      ok: { status: 201, audience: "studio", schema: "StudioMessageReport", value: messageReportOf(row), now },
    };
  });
}
