// Studio's support cases, slice 8's part 1 (the contract's listStudioSupportCases, getStudioSupportCase,
// updateStudioSupportCase and resolveStudioSupportCase; S04; spec §14, §17, §19, §32; FQ71 to FQ73;
// ADR-057; T7, T8, T9, T13, T14, T22, T24, T46, T54; docs/plans/stage-2-support.md section 2).
//
// Support and admin read every case, its account masked (its reference and the number's last two digits,
// T13), its subject's states and amounts but never the code (T13) or a budget (T8), every step with the
// operator who acted, and its evidence through URLs signed for the operator, each signing audited (spec
// §32). Support and admin take a case, note it (internal, never the buyer's) and write to its buyer; only an
// admin resolves it or answers its appeal (FQ71, FQ72). Resolving a pickup problem ends its hold once: lifted
// with a new deadline (FQ73), or the reservation cancelled, released once (T22, T23). Finance has nothing
// here (spec §32's least privilege): the contract names no finance role, and `decide`'s `studio.call`
// refuses it before anything is looked up.
//
// Locks (T24, ADR-057): the case `FOR UPDATE` first; then, for a resolution that ends a hold, the request
// `FOR NO KEY UPDATE`, the variant `FOR SHARE`, the line `FOR UPDATE` and the reservation `FOR NO KEY
// UPDATE` (ADR-042, as a cancellation takes them); the clock after them (T1).

import { HOLD_LIFETIME, holdDeadline, type OpeningPeriod } from "@monbro/domain/time";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import {
  audit,
  idempotencyKey,
  ifMatch,
  outbox,
  requestHash,
  runCommand,
  type Outcome,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { lockIntent } from "./intents.ts";
import { jobAt } from "./jobs.ts";
import { endHold, releaseLapsed } from "./reservation-holds.ts";
import { reservationAt } from "./reservations.ts";
import { send } from "./respond.ts";
import { lockLine, lockVariants } from "./stock-ledger.ts";
import { studioActor } from "./studio-verification.ts";
import {
  addEvent,
  appealOf,
  bumpCase,
  caseRow,
  caseRows,
  evidenceOf,
  historyOf,
  instantOf,
  lockCase,
  operatorOf,
  signEvidence,
  subjectOf,
  type CaseOutcome,
  type CaseRow,
} from "./support-cases.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

/** The account as a case shows it: masked (the contract's StudioCaseAccount; T13). */
const accountOf = (row: CaseRow) => ({
  account_id: row.user_id,
  reference: row.account_reference,
  phone_suffix: row.phone_suffix,
});

/** The case as support and admin read it (the contract's StudioSupportCase), its evidence unsigned. */
export async function studioCase(
  tx: postgres.TransactionSql,
  caseId: string,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const row = await caseRow(tx, caseId);
  if (row === undefined) throw new Error("studio-support: a case went missing in its own transaction");
  const { subject, money } = await subjectOf(tx, row, now, true);
  return {
    id: row.id,
    reference: row.reference,
    kind: row.kind,
    state: row.state,
    opened_by: row.opened_by,
    account: accountOf(row),
    ...(subject === null ? {} : { subject }),
    statement: row.statement,
    evidence: await evidenceOf(tx, caseId),
    on_hold: row.on_hold,
    ...(row.assignee_id === null ? {} : { assignee: operatorOf(row.assignee_id, row.assignee_name) }),
    history: await historyOf(tx, caseId, true),
    ...(row.outcome === null ||
    row.resolution_message === null ||
    row.resolution_reason === null ||
    row.resolved_by === null
      ? {}
      : {
          resolution: {
            outcome: row.outcome,
            message: row.resolution_message,
            reason: row.resolution_reason,
            by: operatorOf(row.resolved_by, row.resolver_name),
            decided_at: instantOf(row.resolved_us),
            ...(row.new_deadline_us === null ? {} : { new_deadline: instantOf(row.new_deadline_us) }),
            ...(money === null ? {} : { money }),
          },
        }),
    ...appealOf(row),
    version: row.version,
    opened_at: instantOf(row.opened_us),
    updated_at: instantOf(row.updated_us),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/**
 * Signs a Studio answer's evidence URLs for its operator (T14), after the transaction, once the read is in
 * the audit trail (spec §32's restricted evidence download): no URL is signed that the trail doesn't hold.
 */
function finishForOperator(deps: Deps, request: FastifyRequest, operationId: string, caseId: string) {
  return async (answer: Readonly<Record<string, unknown>>): Promise<Record<string, unknown>> => {
    const out = structuredClone(answer) as Record<string, unknown>;
    const evidence = out["evidence"];
    if (Array.isArray(evidence) && evidence.length > 0) {
      await deps.sql.begin(async (tx) => {
        const now = await deps.clock.sample(tx);
        const operator = studioActor(request, operationId, now);
        if ("refusal" in operator) throw new Error("studio-support: the operator lost the role mid-answer");
        await audit(tx, {
          actorId: operator.userId,
          action: "support_case.evidence_read",
          targetType: "support_case",
          targetId: caseId,
          reason: null,
          requestId: request.id,
          now,
        });
      });
      await signEvidence(deps, out);
    }
    return out;
  };
}

// ---- The queue.

/** The queue's groups in its order, by their mark in a cursor: held, waiting, resolved. */
const GROUPS = ["h", "w", "r"] as const;

/** Holds first, then the cases waiting (an appeal too), then the resolved; the oldest opened first, then id. */
const QUEUE_ORDER = (tx: postgres.TransactionSql) => tx`
  (CASE WHEN c.kind = 'pickup_problem' AND c.resolved_at IS NULL
             AND EXISTS (SELECT 1 FROM app.reservation h WHERE h.id = c.reservation_id AND h.on_hold) THEN 0
        WHEN c.resolved_at IS NULL OR c.state = 'appealed' THEN 1 ELSE 2 END),
  (EXTRACT(EPOCH FROM c.opened_at) * 1000000)::int8, c.id COLLATE "C"`;

/**
 * A row's place in the queue as this page saw it: its group, and its id, which gives when it opened. Neither its
 * id nor that time ever changes, so the next page starts there wherever the case has gone since: one resolved
 * meanwhile would otherwise skip every case still waiting. The contract's cursor is opaque.
 */
const cursorOf = ({ id, on_hold: held, state, resolved_us: resolved }: CaseRow) =>
  `${GROUPS[held ? 0 : resolved === null || state === "appealed" ? 1 : 2]}.${id}`;

/**
 * S04's queue (listStudioSupportCases), for support and admin: holds first, then the cases waiting, the
 * oldest first, then id; one state's or kind's when asked; each account masked (T13).
 */
export async function listStudioSupportCases(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { state?: string; kind?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioSupportCases", now);
    if ("refusal" in operator) return operator;
    const order = QUEUE_ORDER(tx);
    let after: postgres.PendingQuery<postgres.Row[]> = tx`true`;
    if (query.cursor !== undefined) {
      const [mark = "", id = "", ...more] = query.cursor.split(".");
      const group = GROUPS.findIndex((one) => one === mark);
      if (group < 0 || !ID.test(id) || more.length > 0) return { invalid: "cursor" };
      const [from] = await tx`SELECT 1 FROM app.support_case WHERE id = ${id}`;
      if (from === undefined) return { invalid: "cursor" };
      after = tx`(${order}) > (SELECT ${group}::int, (EXTRACT(EPOCH FROM o.opened_at) * 1000000)::int8, o.id COLLATE "C"
                               FROM app.support_case o WHERE o.id = ${id})`;
    }
    const rows = await caseRows(
      tx,
      tx`(${query.state ?? null}::text IS NULL OR c.state = ${query.state ?? null})
         AND (${query.kind ?? null}::text IS NULL OR c.kind = ${query.kind ?? null}) AND ${after}
         ORDER BY ${order} LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    const items = [];
    for (const row of shown) {
      const { subject } = await subjectOf(tx, row, now, true);
      items.push({
        id: row.id,
        reference: row.reference,
        kind: row.kind,
        state: row.state,
        opened_by: row.opened_by,
        account: accountOf(row),
        ...(subject === null ? {} : { subject_title: subject["title"] }),
        on_hold: row.on_hold,
        ...(row.assignee_id === null ? {} : { assignee: operatorOf(row.assignee_id, row.assignee_name) }),
        opened_at: instantOf(row.opened_us),
        updated_at: instantOf(row.updated_us),
      });
    }
    return {
      page: {
        items,
        ...(last === undefined ? {} : { next_cursor: cursorOf(last) }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioSupportCasePage", answer.page);
}

/** One case (getStudioSupportCase; S04), for support and admin, its evidence signed for the operator and audited. */
export async function getStudioSupportCase(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "getStudioSupportCase", now);
    if ("refusal" in operator) return operator;
    const [found] = await tx`SELECT 1 FROM app.support_case WHERE id = ${caseId}`;
    if (found === undefined) return { refusal: "NOT_FOUND" as const };
    return { value: await studioCase(tx, caseId, now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  const out = await finishForOperator(deps, request, "getStudioSupportCase", caseId)(answer.value);
  return send(reply, 200, "studio", "StudioSupportCase", out);
}

// ---- Steps.

type Action =
  | { readonly action: "take" }
  | { readonly action: "note"; readonly text: string }
  | { readonly action: "message"; readonly text: string };

type Decision =
  | { readonly action: "resolve"; readonly outcome: CaseOutcome; readonly message: string; readonly reason: string }
  | { readonly action: "answer_appeal"; readonly message: string; readonly reason: string };

function studioRefusal(deps: Deps, request: FastifyRequest, operationId: string, caseId: string) {
  return async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const operator = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const [found] = await tx`SELECT 1 FROM app.support_case WHERE id = ${caseId}`;
    return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
}

/** The receipt of a Studio step on a case, or the refusal to answer at once when there's no key. */
async function studioReceipt(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: string,
  caseId: string,
) {
  const refusal = studioRefusal(deps, request, operationId, caseId);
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
 * One step on a case (updateStudioSupportCase; S04; spec §17, §19), for support and admin, as one command
 * (T54): the receipt; the case `FOR UPDATE` (NOT_FOUND if there's none); the clock and the policy after it
 * (T1); `If-Match` (missing INVALID_REQUEST, stale VERSION_CONFLICT). Take: an open case reads in_review,
 * assigned to the operator; an appealed one stays appealed, assigned to them; any other STATE_CONFLICT. A
 * note, internal, in any state: never the buyer's. A message to the buyer while not resolved, on a case its
 * buyer opened, else STATE_CONFLICT. Each one version up, in the history with the operator and in the audit
 * trail (never the words, which the history keeps); a step the buyer reads has its event with ids only (T46),
 * a case Studio opened none.
 */
export async function updateStudioSupportCase(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const body = request.body as Action;
  const operationId = "updateStudioSupportCase";
  const prepared = await studioReceipt(deps, request, reply, operationId, caseId);
  if ("answered" in prepared) return prepared.answered;
  const expected = ifMatch(request.headers["if-match"]);
  return runCommand(
    deps,
    reply,
    prepared.receipt,
    async (tx): Promise<Outcome> => {
      const first = studioActor(request, operationId, await deps.clock.sample(tx));
      if ("refusal" in first) return first;
      const locked = await lockCase(tx, caseId);
      if (locked === undefined) return { refusal: "NOT_FOUND" };
      const now = await deps.clock.sample(tx);
      const operator = studioActor(request, operationId, now);
      if ("refusal" in operator) return operator;
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      if (locked.version !== expected)
        return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
      let version: number;
      if (body.action === "take") {
        if (locked.state !== "open" && locked.state !== "appealed") return { refusal: "STATE_CONFLICT" };
        await addEvent(tx, caseId, { kind: "taken", text: null, photos: 0, operatorId: operator.userId }, now);
        version = await bumpCase(
          tx,
          caseId,
          now,
          tx`assignee_id = ${operator.userId}, state = ${locked.state === "open" ? "in_review" : "appealed"}`,
        );
      } else if (body.action === "note") {
        await addEvent(tx, caseId, { kind: "note", text: body.text, photos: 0, operatorId: operator.userId }, now);
        version = await bumpCase(tx, caseId, now);
      } else {
        // Words to the buyer while the case isn't resolved; a case Studio opened has no buyer to write to.
        if (locked.state === "resolved" || locked.opened_by === "studio") return { refusal: "STATE_CONFLICT" };
        await addEvent(
          tx,
          caseId,
          { kind: "support_message", text: body.text, photos: 0, operatorId: operator.userId },
          now,
        );
        version = await bumpCase(tx, caseId, now);
      }
      await audit(tx, {
        actorId: operator.userId,
        action: `support_case.${body.action}`,
        targetType: "support_case",
        targetId: caseId,
        reason: null,
        requestId: request.id,
        now,
      });
      // A step the buyer reads tells them (ids only); a note, or any step on a case Studio opened, nobody.
      if (body.action !== "note" && locked.opened_by === "buyer") {
        await outbox(tx, {
          type: "support_case.updated",
          aggregateType: "support_case",
          aggregateId: caseId,
          aggregateVersion: version,
          requestId: request.id,
          now,
          payload: { case_id: caseId },
        });
      }
      const value = await studioCase(tx, caseId, now);
      return { ok: { status: 201, audience: "studio", schema: "StudioSupportCase", value, now } };
    },
    finishForOperator(deps, request, operationId, caseId),
  );
}

/** What a held reservation's lock read gives: its request, line and the hours it was reserved with. */
interface HeldFacts {
  readonly reservation_id: string;
  readonly intent_id: string;
  readonly variant_id: string;
  readonly branch_id: string;
  readonly condition: "new" | "used";
  readonly pickup_hours: OpeningPeriod[];
  readonly hold_left_us: string;
}

/**
 * Decides a case (resolveStudioSupportCase; S04; spec §14, §17, §19; FQ71 to FQ73), for admin, as one
 * command (T54): the receipt; the case `FOR UPDATE` (NOT_FOUND if there's none); for a pickup problem not
 * resolved, its request and reservation in ADR-042's order (ADR-057), with the variant and the line between
 * them for reservation_cancelled, which releases the units; the clock and the
 * policy after them (T1); `If-Match` (missing INVALID_REQUEST, stale VERSION_CONFLICT). Resolve: an open or
 * in-review case, else STATE_CONFLICT; a case holding its reservation now with hold_lifted or
 * reservation_cancelled, one holding nothing with closed, else INVALID_REQUEST naming `outcome`.
 * hold_lifted: the reservation's deadline becomes the time left when the hold began, counted from now, and
 * never less than FQ47's window from now (FQ73), moved to the end of the branch's next opening period if
 * it would fall while the branch is closed (FQ47), the lapse due then; reservation_cancelled: the
 * reservation released once (`endHold`, reading `resolved`, its code void, its purchase cancelled) and its
 * request active again, as a cancellation leaves it. Answer an appeal: an appealed case, else
 * STATE_CONFLICT; it reads resolved again with the answer, the resolution as it was (FQ72). Each in the
 * history and the audit trail with the internal reason, and its events with ids only (T46), a case Studio
 * opened none.
 */
export async function resolveStudioSupportCase(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const body = request.body as Decision;
  const operationId = "resolveStudioSupportCase";
  const prepared = await studioReceipt(deps, request, reply, operationId, caseId);
  if ("answered" in prepared) return prepared.answered;
  const { receipt } = prepared;
  const expected = ifMatch(request.headers["if-match"]);
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const first = studioActor(request, operationId, await deps.clock.sample(tx));
      if ("refusal" in first) return first;
      const locked = await lockCase(tx, caseId);
      if (locked === undefined) return { refusal: "NOT_FOUND" };
      // A pickup problem not resolved may still hold its reservation: its locks, in ADR-042's order; the
      // variant and the line only for a cancellation, which releases the units.
      const cancelling = body.action === "resolve" && body.outcome === "reservation_cancelled";
      const [facts] = await tx<HeldFacts[]>`
        SELECT r.id AS reservation_id, r.intent_id, r.variant_id, r.branch_id, r.condition, r.pickup_hours,
               (EXTRACT(EPOCH FROM c.hold_left) * 1000000)::int8::text AS hold_left_us
        FROM app.support_case c JOIN app.reservation r ON r.id = c.reservation_id
        WHERE c.id = ${caseId} AND c.kind = 'pickup_problem' AND c.resolved_at IS NULL
      `;
      if (facts !== undefined) {
        if ((await lockIntent(tx, facts.intent_id)) === undefined) {
          throw new Error("studio-support: a held reservation's request went missing");
        }
        if (cancelling) await lockVariants(tx, [facts.variant_id], "share");
      }
      const line =
        facts === undefined || !cancelling
          ? undefined
          : await lockLine(tx, { branchId: facts.branch_id, variantId: facts.variant_id, condition: facts.condition });
      const held = facts === undefined ? undefined : await reservationAt(tx, facts.reservation_id, true);
      const now = await deps.clock.sample(tx);
      const operator = studioActor(request, operationId, now);
      if ("refusal" in operator) return operator;
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      if (locked.version !== expected)
        return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
      const at = pgInstant(now.epochMicroseconds);

      if (body.action === "answer_appeal") {
        if (locked.state !== "appealed") return { refusal: "STATE_CONFLICT" };
        await addEvent(
          tx,
          caseId,
          { kind: "appeal_answered", text: body.message, photos: 0, operatorId: operator.userId },
          now,
        );
        const version = await bumpCase(
          tx,
          caseId,
          now,
          tx`state = 'resolved', appeal_answer = ${body.message}, appeal_reason = ${body.reason},
             answered_by = ${operator.userId}, answered_at = ${at}`,
        );
        await decided(
          tx,
          request,
          operator.userId,
          locked,
          caseId,
          "support_case.answer_appeal",
          body.reason,
          version,
          now,
        );
        const value = await studioCase(tx, caseId, now);
        return { ok: { status: 201, audience: "studio", schema: "StudioSupportCase", value, now } };
      }

      if (locked.state !== "open" && locked.state !== "in_review") return { refusal: "STATE_CONFLICT" };
      const holding = held !== undefined && held.stored === "reserved" && held.on_hold;
      const fits = holding ? body.outcome !== "closed" : body.outcome === "closed";
      if (!fits) return { refusal: "INVALID_REQUEST", facts: { param: "outcome" } };
      let newDeadline: bigint | null = null;
      if (holding && facts !== undefined) {
        if (body.outcome === "hold_lifted") {
          // FQ73's default: the time that was left when the hold began, counted again from now, and never
          // less than FQ47's window from now; as FQ47 has it, never an instant the branch is closed by its
          // hours, but the end of its next opening period then (`holdDeadline` from `now + beyond`, so from
          // now plus the greater of the time left and the 24 hours).
          const left = fromMicros(facts.hold_left_us) ?? 0n;
          const beyond = left > HOLD_LIFETIME ? left - HOLD_LIFETIME : 0n;
          newDeadline = holdDeadline(now.epochMicroseconds + beyond, facts.pickup_hours);
          await liftHold(tx, held, facts.intent_id, newDeadline, request.id, now);
        } else {
          if (line === undefined) throw new Error("studio-support: a cancellation's line wasn't locked");
          const released = await releaseLapsed(tx, line, now);
          await endHold(tx, released, held, { state: "resolved", key: receipt.key, requestId: request.id }, now);
          // Open again, unless Studio removed the request since the reservation, which it kept (FQ74).
          await tx`
            UPDATE app.intent
            SET state = CASE WHEN state = 'removed' THEN state ELSE 'active' END, reserved_until = NULL,
                version = version + 1, updated_at = ${at}
            WHERE id = ${facts.intent_id}
          `;
        }
      }
      await addEvent(tx, caseId, { kind: "resolved", text: body.message, photos: 0, operatorId: operator.userId }, now);
      const version = await bumpCase(
        tx,
        caseId,
        now,
        tx`state = 'resolved', outcome = ${body.outcome}, resolution_message = ${body.message},
           resolution_reason = ${body.reason}, resolved_by = ${operator.userId}, resolved_at = ${at},
           new_deadline = ${newDeadline === null ? null : pgInstant(newDeadline)}`,
      );
      await decided(tx, request, operator.userId, locked, caseId, "support_case.resolve", body.reason, version, now);
      const value = await studioCase(tx, caseId, now);
      return { ok: { status: 201, audience: "studio", schema: "StudioSupportCase", value, now } };
    },
    finishForOperator(deps, request, operationId, caseId),
  );
}

/**
 * A decision's audit row, with its internal reason, and its event with ids only (T46, T55); none for a case
 * Studio opened, which has no buyer to tell (StudioSupportCase.opened_by).
 */
async function decided(
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  operatorId: string,
  locked: { readonly opened_by: "buyer" | "studio" },
  caseId: string,
  action: "support_case.resolve" | "support_case.answer_appeal",
  reason: string,
  version: number,
  now: ServerNow,
): Promise<void> {
  await audit(tx, {
    actorId: operatorId,
    action,
    targetType: "support_case",
    targetId: caseId,
    reason,
    requestId: request.id,
    now,
  });
  if (locked.opened_by === "studio") return;
  await outbox(tx, {
    type: action === "support_case.resolve" ? "support_case.resolved" : "support_case.updated",
    aggregateType: "support_case",
    aggregateId: caseId,
    aggregateVersion: version,
    requestId: request.id,
    now,
    payload: { case_id: caseId },
  });
}

/**
 * Lifts a held reservation's hold (FQ73): no longer `on_hold`, due at `deadline`, one version up; its request
 * reserved until then, one version up, or still removed with no end if Studio removed it (0035; FQ74); the lapse due then (`jobAt`); `reservation.hold_lifted` with ids
 * only (T46).
 */
async function liftHold(
  tx: postgres.TransactionSql,
  held: {
    readonly id: string;
    readonly version: number;
    readonly intent_id: string;
    readonly offer_id: string;
    readonly branch_id: string;
  },
  intentId: string,
  deadline: bigint,
  requestId: string,
  now: ServerNow,
): Promise<void> {
  const at = pgInstant(now.epochMicroseconds);
  const until = pgInstant(deadline);
  const version = held.version + 1;
  await tx`
    UPDATE app.reservation SET on_hold = false, deadline = ${until}, version = ${version}, updated_at = ${at}
    WHERE id = ${held.id}
  `;
  await tx`
    UPDATE app.intent
    SET reserved_until = CASE WHEN state = 'removed' THEN NULL ELSE ${until}::timestamptz END,
        version = version + 1, updated_at = ${at}
    WHERE id = ${intentId}
  `;
  await jobAt(tx, "reservation.lapse", held.id, newId("job"), deadline, now);
  await outbox(tx, {
    type: "reservation.hold_lifted",
    aggregateType: "reservation",
    aggregateId: held.id,
    aggregateVersion: version,
    requestId,
    now,
    payload: { reservation_id: held.id, intent_id: held.intent_id, offer_id: held.offer_id, branch_id: held.branch_id },
  });
}
