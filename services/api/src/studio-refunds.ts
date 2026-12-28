// Studio's refunds (the contract's listStudioRefunds, getStudioRefund, reconcileStudioRefund, followStudioRefund and
// relaunchStudioRefund; S10; spec §17, §19, §27, §30, §32; T1, T7, T9, T34, T39, T41, T43, T54; F12, F16; UX10; FQ126;
// docs/plans/stage-4-refunds.md sections 5 and 7). For finance and administration alone. Every read, question and
// decision is in the audit trail: who, when and, but for the list, about which refund.
//
// Nobody starts a refund here, types its sum or says it's done: they ask the partner about one, follow it, and have
// another made once the partner said that one gave nothing back.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Actor } from "./authz/actor.ts";
import {
  audit,
  idempotencyKey,
  ifMatch,
  requestHash,
  runCommand,
  type Outcome,
  type Receipt,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import type { PartnerReply } from "./money/partner-talk.ts";
import type { Partner } from "./money/payments.ts";
import { askRefund, canMakeAgain } from "./money/refund-jobs.ts";
import {
  readRefundState,
  refundEnded,
  refundOwed,
  refundRows,
  refundSummary,
  refundToCheck,
  studioRefund,
  type RefundState,
} from "./money/refund-reads.ts";
import { lockRefund, mayLeave, type RefundCase } from "./money/refund-word.ts";
import { addRefundStep, changeRefund, isOwed, makeRefund } from "./money/refunds.ts";
import { moneyOfRefund, ownMoney } from "./money/whose.ts";
import { send } from "./respond.ts";
import { viewerOf } from "./studio-support.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, later, pgInstant, requestedInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** The furthest a next look may be set (the contract's StudioRefundFollow). */
const FOLLOWED_WITHIN_MS = 30 * 24 * 3_600_000;

const record = (
  tx: Tx,
  request: FastifyRequest,
  operatorId: string,
  action: "refund.list" | "refund.read" | "refund.check" | "refund.follow" | "refund.relaunch",
  refundId: string | null,
  reason: string | null,
  now: ServerNow,
) =>
  audit(tx, {
    actorId: operatorId,
    action,
    targetType: refundId === null ? null : "refund",
    targetId: refundId,
    reason,
    requestId: request.id,
    now,
  });

/** Whose it is, its partner's, so nobody asks another about it (T34). None for one that doesn't exist. */
async function partnerOf(tx: Tx, refundId: string): Promise<Partner | undefined> {
  const [its] = await tx<{ provider: string; environment: string; simulated: boolean }[]>`
    SELECT provider, environment, simulated FROM app.refund WHERE id = ${refundId}
  `;
  return its;
}

/**
 * One refund at one instant. What each change of it locks first, its debit's order or that debit without one (ADR-077),
 * stays still while its rows are read one after the other, and the clock is read after (T1).
 */
async function readOne(tx: Tx, deps: Pick<Deps, "clock">, refundId: string, viewer: Actor) {
  const [of] = await tx<{ debit_id: string; order_id: string | null }[]>`
    SELECT r.debit_id, d.order_id FROM app.refund r JOIN app.debit d ON d.id = r.debit_id WHERE r.id = ${refundId}
  `;
  if (of === undefined) return undefined;
  if (of.order_id === null) await tx`SELECT 1 FROM app.debit WHERE id = ${of.debit_id} FOR SHARE`;
  else await tx`SELECT 1 FROM app.paid_order WHERE id = ${of.order_id} FOR SHARE`;
  const now = await deps.clock.sample(tx);
  return { value: await studioRefund(tx, refundId, viewer, now), now };
}

// ---- S10's list.

/** A row's place, as its page saw it: a refund that moves meanwhile makes no other be skipped. */
const CURSOR = /^([ou])\.(\d{1,17})\.([A-Za-z0-9_-]{1,64})$/u;
const FINISHED: readonly RefundState[] = ["confirmed", "cancelled"];

/** Whether `r` reads as one of `states` at `at`; those stored so are named too, for their index. */
const readsAs = (tx: Tx, states: readonly RefundState[], at: string) => tx`(
  ${readRefundState(tx, at)} = ANY (${states}) AND ${
    states.every((state) => FINISHED.includes(state))
      ? refundEnded(tx)
      : states.some((state) => FINISHED.includes(state))
        ? tx`true`
        : refundOwed(tx)
  })`;

/** S10 (listStudioRefunds): the oldest owed first; the last changed first, when only finished ones are asked for. */
export async function listStudioRefunds(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { to_check?: boolean; state?: RefundState[]; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const finished = query.state?.every((state) => FINISHED.includes(state)) ?? false;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioRefunds", now);
    if ("refusal" in operator) return operator;
    let after = tx`true`;
    if (query.cursor !== undefined) {
      const [, mark, micros, id] = CURSOR.exec(query.cursor) ?? [];
      if (mark !== (finished ? "u" : "o") || micros === undefined || id === undefined) return { invalid: "cursor" };
      const from = pgInstant(BigInt(micros));
      after = finished
        ? tx`(r.updated_at, r.id COLLATE "C") < (${from}, ${id})`
        : tx`(r.owed_since, r.id COLLATE "C") > (${from}, ${id})`;
    }
    const at = pgInstant(now.epochMicroseconds);
    const order = finished ? tx`r.updated_at DESC, r.id COLLATE "C" DESC` : tx`r.owed_since, r.id COLLATE "C"`;
    const rows = await refundRows(
      tx,
      // An array: chosen first, then read by their ids.
      tx`r.id = ANY (ARRAY(
           SELECT r.id FROM app.refund r
           WHERE ${query.state === undefined ? tx`true` : readsAs(tx, query.state, at)}
             AND ${query.to_check === true ? refundToCheck(tx, at) : tx`true`} AND ${after}
           ORDER BY ${order} LIMIT ${limit + 1}))
         ORDER BY ${order}`,
      now,
    );
    await record(tx, request, operator.userId, "refund.list", null, null, now);
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    const place = last && (finished ? `u.${last.updated_us}.${last.id}` : `o.${last.owed_us}.${last.id}`);
    return {
      page: {
        items: shown.map(refundSummary),
        ...(place === undefined ? {} : { next_cursor: place }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioRefundPage", answer.page);
}

// ---- One refund.

/** One refund (getStudioRefund; S10). */
export async function getStudioRefund(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { refund_id: refundId } = request.params as { refund_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const operator = studioActor(request, "getStudioRefund", await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const read = await readOne(tx, deps, refundId, viewerOf(request));
    if (read === undefined) return { refusal: "NOT_FOUND" as const };
    await record(tx, request, operator.userId, "refund.read", refundId, null, read.now);
    return { value: read.value };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioRefund", answer.value);
}

/**
 * « Vérifier le statut » (reconcileStudioRefund; S10; UX10; F16): the partner is asked about this very
 * instruction, with the reason, and no transaction open (T24). It never sends one (T41). A partner this server doesn't
 * have gives no answer.
 */
export async function reconcileStudioRefund(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { refund_id: refundId } = request.params as { refund_id: string };
  const { reason } = request.body as { reason: string };
  const may = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "reconcileStudioRefund", now);
    if ("refusal" in operator) return operator;
    const its = await partnerOf(tx, refundId);
    if (its === undefined) return { refusal: "NOT_FOUND" as const };
    await record(tx, request, operator.userId, "refund.check", refundId, reason, now);
    return { operatorId: operator.userId, its };
  });
  if ("refusal" in may) return problem(reply, may.refusal);
  const { partner } = deps;
  const said: PartnerReply =
    partner !== undefined && partner.provider === may.its.provider && partner.environment === may.its.environment
      ? await askRefund(deps, partner, refundId, { operatorId: may.operatorId, reason })
      : "unreachable";
  const read = await deps.sql.begin((tx) => readOne(tx, deps, refundId, viewerOf(request)));
  if (read === undefined) throw new Error("studio-refunds: a refund went missing");
  return send(reply, 200, "studio", "StudioRefundCheck", { reply: said, refund: read.value });
}

/** A command on one refund: its locks, then the clock, the policy again and `If-Match` (T1, T6, T54). */
async function heldFor(
  tx: Tx,
  deps: Deps,
  request: FastifyRequest,
  operationId: string,
  refundId: string,
): Promise<{ readonly held: RefundCase; readonly operatorId: string } | (Refusing & object)> {
  const first = studioActor(request, operationId, await deps.clock.sample(tx));
  if ("refusal" in first) return first;
  const its = await partnerOf(tx, refundId);
  if (its === undefined) return { refusal: "NOT_FOUND" };
  const held = await lockRefund(tx, deps.clock, its, refundId);
  const operator = studioActor(request, operationId, held.now);
  if ("refusal" in operator) return operator;
  const expected = ifMatch(request.headers["if-match"]);
  if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
  if (held.its.version !== expected)
    return { refusal: "VERSION_CONFLICT", facts: { current_version: held.its.version } };
  return { held, operatorId: operator.userId };
}

/** « Suivre » (followStudioRefund; S10; spec §19): who sends it follows the refund from now, and says when they look again. */
export async function followStudioRefund(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { refund_id: refundId } = request.params as { refund_id: string };
  const { next_check_at: asked, note } = request.body as { next_check_at: string; note?: string };
  return runCommand(deps, reply, undefined, async (tx): Promise<Outcome> => {
    const may = await heldFor(tx, deps, request, "followStudioRefund", refundId);
    if ("refusal" in may) return may;
    const { held, operatorId } = may;
    const { its: refund, now } = held;
    if (!isOwed(refund)) return { refusal: "STATE_CONFLICT" };
    const next = requestedInstant(asked);
    if (next === null || next <= now.epochMicroseconds || next > later(now, FOLLOWED_WITHIN_MS))
      return { refusal: "INVALID_REQUEST", facts: { param: "next_check_at" } };
    await changeRefund(tx, refund, now, { assignee_id: operatorId, next_check_at: pgInstant(next) });
    const said = note === undefined ? {} : { note };
    await addRefundStep(tx, refundId, { kind: "followed", byOperator: operatorId, ...said }, now);
    await record(tx, request, operatorId, "refund.follow", refundId, null, now);
    const value = await studioRefund(tx, refundId, viewerOf(request), now);
    return { ok: { status: 200, audience: "studio", schema: "StudioRefund", value, now } };
  });
}

/**
 * « Relancer le remboursement » (relaunchStudioRefund; S10; T39, T41; F12): once the partner said this one failed for
 * good, it's closed and another is made for the same sum, in one transaction, so two are never open at once. The same
 * press again finds the one it made. Another person's step than whoever has a part in that money (FQ150).
 */
export async function relaunchStudioRefund(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { refund_id: refundId } = request.params as { refund_id: string };
  const { reason } = request.body as { reason: string };
  const operationId = "relaunchStudioRefund";
  const refusal = async (tx: Tx): Promise<Refusing> => {
    const actor = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in actor) return actor;
    return (await partnerOf(tx, refundId)) === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(refusal);
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt: Receipt = {
    callerId: actor?.kind === "studio" ? actor.userId : "",
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: refusal,
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const may = await heldFor(tx, deps, request, operationId, refundId);
    if ("refusal" in may) return may;
    const { held, operatorId } = may;
    const { its: refund, now } = held;
    const viewer = viewerOf(request);
    const own = await ownMoney(tx, viewer, await moneyOfRefund(tx, refundId), "refund_id", now);
    if (own !== undefined) return own;
    const { debitId, amountXof } = refund;
    if (!canMakeAgain({ ...refund, doubted: !mayLeave(held) })) return { refusal: "STATE_CONFLICT" };
    await changeRefund(tx, refund, now, { state: "resolved_unpaid", trouble: null });
    await addRefundStep(tx, refundId, { kind: "relaunched", byOperator: operatorId, note: reason }, now);
    const again = await makeRefund(tx, { debitId, amountXof, reason: refund.reason, again: refund }, now);
    await record(tx, request, operatorId, "refund.relaunch", refundId, reason, now);
    const value = await studioRefund(tx, again, viewer, now);
    return { ok: { status: 201, audience: "studio", schema: "StudioRefund", value, now } };
  });
}
