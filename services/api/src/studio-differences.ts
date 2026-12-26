// The partner's statements and the differences with it (the contract's listStudioStatements, getStudioStatement,
// listStudioDifferences, getStudioDifference, reconcileStudioDifference, followStudioDifference, addStudioDifferenceProofs,
// giveBackStudioDifference, proposeStudioDifferenceCorrection and decideStudioCorrection; S12; spec §16, §17, §19, §32;
// F13; T1, T7, T9, T14, T24, T34, T39, T40, T43, T54, T56; FQ127; docs/plans/stage-4-reconciliation.md sections 3 to 6,
// stage-4-corrections.md). For finance and administration alone. Every read, question and step is in the audit trail: who,
// when and, but for the lists, about which one.
//
// Nobody uploads a statement, writes what the partner says, or says that a difference is settled: they ask the partner
// about it, follow it and attach what it wrote, give back money that nobody asked for, or propose a correction of our
// accounts, which another person approves.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { GUEST, type Actor } from "./authz/actor.ts";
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
import {
  approve,
  correctedDifference,
  correcting,
  correctionsOf,
  lockCorrection,
  mayApprove,
  propose,
  refuse,
  type CorrectionKind,
} from "./money/corrections.ts";
import {
  differenceKept,
  lockDifference,
  lockSubject,
  subjectOfDifference,
  type HeldDifference,
  type Subject,
} from "./money/difference-subjects.ts";
import {
  correctionWaits,
  differenceRow,
  differenceRows,
  differenceSummary,
  mayGiveBack,
  statementRows,
  statementSummary,
  studioDifference,
  studioStatement,
} from "./money/difference-reads.ts";
import { addDifferenceStep, changeDifference } from "./money/differences.ts";
import { giveBack } from "./money/give-back.ts";
import { ASKED_RECENTLY_MS, type PartnerReply } from "./money/partner-talk.ts";
import { askPartner } from "./money/payment-jobs.ts";
import type { Partner } from "./money/payments.ts";
import { askPayout } from "./money/payout-jobs.ts";
import { askRefund } from "./money/refund-jobs.ts";
import { missingDays } from "./money/statements.ts";
import type { Refused } from "./pro.ts";
import { send } from "./respond.ts";
import { attachDifferenceProofs, differenceProofsOf, opensProofs, proofsRefused, signProofs } from "./studio-proofs.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, later, pgInstant, requestedInstant } from "./time/instants.ts";
import { lockMyUploads } from "./uploads.ts";

type Tx = postgres.TransactionSql;

/** The furthest a next look may be set (the contract's StudioDifferenceFollow). */
const FOLLOWED_WITHIN_MS = 30 * 24 * 3_600_000;

const record = (
  tx: Tx,
  request: FastifyRequest,
  operatorId: string,
  action:
    | "statement.list"
    | "statement.read"
    | "difference.list"
    | "difference.read"
    | "difference.check"
    | "difference.follow"
    | "difference.add_proofs"
    | "difference.give_back"
    | "difference.proof_read"
    | "difference.propose_correction"
    | "correction.approve"
    | "correction.refuse",
  targetId: string | null,
  reason: string | null,
  now: ServerNow,
) =>
  audit(tx, {
    actorId: operatorId,
    action,
    targetType:
      targetId === null
        ? null
        : action === "statement.read"
          ? "statement"
          : action === "correction.approve" || action === "correction.refuse"
            ? "correction"
            : "difference",
    targetId,
    reason,
    requestId: request.id,
    now,
  });

// ---- Statements.

/** Whether it's a day of the calendar, written as ours are. */
function isDay(value: string): boolean {
  const at = /^\d{4}-\d{2}-\d{2}$/u.test(value) ? Date.parse(`${value}T00:00:00Z`) : Number.NaN;
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(value);
}

/** S12's statements, the last day first (listStudioStatements), with every day over whose own hasn't come. */
export async function listStudioStatements(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { cursor, limit = 20 } = request.query as { cursor?: string; limit?: number };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioStatements", now);
    if ("refusal" in operator) return operator;
    if (cursor !== undefined && !isDay(cursor)) return { invalid: "cursor" };
    // Each partner's day has one, and this server has one partner.
    const rows = await statementRows(
      tx,
      tx`${cursor === undefined ? tx`true` : tx`s.day < ${cursor}::date`} ORDER BY s.day DESC, s.id COLLATE "C" LIMIT ${limit + 1}`,
    );
    const missing = deps.partner === undefined ? [] : await missingDays(tx, deps.partner, now);
    await record(tx, request, operator.userId, "statement.list", null, null, now);
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map(statementSummary),
        missing_days: missing,
        ...(last === undefined ? {} : { next_cursor: last.day }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioStatementPage", answer.page);
}

/** One day's statement, beside our side of that day (getStudioStatement). */
export async function getStudioStatement(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { statement_id: statementId } = request.params as { statement_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const operator = studioActor(request, "getStudioStatement", await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    // Held still: it's compared, and its day closed, by a job that writes on it last.
    const [its] = await tx`SELECT 1 FROM app.partner_statement WHERE id = ${statementId} FOR SHARE`;
    if (its === undefined) return { refusal: "NOT_FOUND" as const };
    const now = await deps.clock.sample(tx);
    await record(tx, request, operator.userId, "statement.read", statementId, null, now);
    return { value: await studioStatement(tx, statementId, now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioStatement", answer.value);
}

// ---- Differences.

/** A row's place, as its page saw it: among those open, by when it was found; among those settled, by its last change. */
const CURSOR = /^([os])\.(\d{1,17})\.([A-Za-z0-9_-]{1,64})$/u;
type State = "open" | "correction_proposed" | "settled";

/** S12 / Écarts (listStudioDifferences): those not settled, the oldest found first; then the others, the last changed first. */
export async function listStudioDifferences(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { state?: State[]; statement_id?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const wants = (state: State) => query.state?.includes(state) ?? true;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioDifferences", now);
    if ("refusal" in operator) return operator;
    const [, mark, micros, from] = query.cursor === undefined ? [] : (CURSOR.exec(query.cursor) ?? []);
    if (query.cursor !== undefined && (micros === undefined || from === undefined)) return { invalid: "cursor" };
    const place = tx`(${pgInstant(BigInt(micros ?? 0))}::timestamptz, ${from ?? ""})`;
    const shownBy =
      query.statement_id === undefined
        ? tx`true`
        : tx`EXISTS (SELECT 1 FROM app.statement_difference d
                     WHERE d.statement_id = ${query.statement_id} AND d.difference_id = f.id)`;
    // Those a correction waits about are few, and whether one still does what was shown is worked out (./money/corrections.ts).
    const waiting = await correctionWaits(tx, now);
    const states = tx`CASE WHEN f.id = ANY (${waiting}) THEN ${wants("correction_proposed")}::boolean ELSE ${wants("open")}::boolean END`;
    // Chosen first, in their order, then read by their ids.
    const chosen = await tx<{ id: string; open: boolean; place_us: string }[]>`
      (SELECT f.id, true AS open, (extract(epoch FROM f.opened_at) * 1000000)::int8::text AS place_us
       FROM app.difference f
       WHERE f.settled_at IS NULL AND ${mark !== "s"} AND ${states} AND ${shownBy}
         AND ${mark === "o" ? tx`(f.opened_at, f.id COLLATE "C") > ${place}` : tx`true`}
       ORDER BY f.opened_at, f.id COLLATE "C" LIMIT ${limit + 1})
      UNION ALL
      (SELECT f.id, false, (extract(epoch FROM f.updated_at) * 1000000)::int8::text
       FROM app.difference f
       WHERE f.settled_at IS NOT NULL AND ${wants("settled")} AND ${shownBy}
         AND ${mark === "s" ? tx`(f.updated_at, f.id COLLATE "C") < ${place}` : tx`true`}
       ORDER BY f.updated_at DESC, f.id COLLATE "C" DESC LIMIT ${limit + 1})
      LIMIT ${limit + 1}
    `;
    const shown = chosen.slice(0, limit);
    const rows = await differenceRows(tx, tx`f.id = ANY (${shown.map(({ id }) => id)})`, now);
    await record(tx, request, operator.userId, "difference.list", null, null, now);
    const last = chosen.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.flatMap(({ id }) =>
          rows.filter((row) => row.id === id).map((row) => differenceSummary(row, waiting.includes(id))),
        ),
        ...(last === undefined ? {} : { next_cursor: `${last.open ? "o" : "s"}.${last.place_us}.${last.id}` }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioDifferencePage", answer.page);
}

/** Whoever asks, as the authorization module knows them. */
const viewerOf = (request: FastifyRequest): Actor => request.authenticated?.actor ?? GUEST;

/** One at one instant, held still while its rows are read one after the other, the clock after (T1). */
async function readOne(tx: Tx, deps: Pick<Deps, "clock">, id: string, viewer: Actor) {
  const [its] = await tx`SELECT 1 FROM app.difference WHERE id = ${id} FOR SHARE`;
  if (its === undefined) return undefined;
  const now = await deps.clock.sample(tx);
  return { value: await studioDifference(tx, id, await differenceProofsOf(tx, id), viewer, now), now };
}

/**
 * Signs the files of its proofs, after the transaction, once the read is in the audit trail (T14; spec §32's restricted
 * evidence download): no URL is signed that the trail doesn't hold.
 */
const finish =
  (deps: Deps, request: FastifyRequest, operationId: string, id: string) =>
  async (answer: Readonly<Record<string, unknown>>): Promise<Record<string, unknown>> => {
    const out = structuredClone(answer) as Record<string, unknown>;
    const proofs = out["proofs"] as Record<string, unknown>[];
    if (proofs.length === 0) return out;
    const now = await deps.sql.begin(async (tx) => {
      const at = await deps.clock.sample(tx);
      const operator = studioActor(request, operationId, at);
      if ("refusal" in operator) throw new Error("studio-differences: the operator lost the role mid-answer");
      if (!opensProofs(request, at)) return undefined;
      await record(tx, request, operator.userId, "difference.proof_read", id, null, at);
      return at;
    });
    if (now !== undefined) await signProofs(deps, proofs, now);
    return out;
  };

/** One difference (getStudioDifference). */
export async function getStudioDifference(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { difference_id: id } = request.params as { difference_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const operator = studioActor(request, "getStudioDifference", await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const read = await readOne(tx, deps, id, viewerOf(request));
    if (read === undefined) return { refusal: "NOT_FOUND" as const };
    await record(tx, request, operator.userId, "difference.read", id, null, read.now);
    return { value: read.value };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  const out = await finish(deps, request, "getStudioDifference", id)(answer.value);
  return send(reply, 200, "studio", "StudioDifference", out);
}

/** Asks the partner's record about an instruction of ours, with no transaction open (T24): never sends one (T41). */
async function askAbout(
  deps: Deps,
  its: Partner,
  subject: Subject,
  asker: { readonly operatorId: string; readonly reason: string },
): Promise<PartnerReply> {
  const { partner } = deps;
  // A partner this server doesn't have gives no answer.
  if (partner === undefined || partner.provider !== its.provider || partner.environment !== its.environment)
    return "unreachable";
  if (subject.kind === "payment") return askPartner(deps, partner, subject.id, { operatorId: asker.operatorId });
  if (subject.kind === "refund") return askRefund(deps, partner, subject.id, asker);
  if (subject.kind === "payout") return askPayout(deps, partner, subject.id, asker);
  throw new Error("studio-differences: nothing of ours to ask about");
}

/**
 * « Vérifier auprès du partenaire » (reconcileStudioDifference; spec §16; F13): its record is asked about that very
 * movement, with the reason. Its answer is applied as any word of it, and settles the difference if the two agree. Only a
 * statement says more of a movement we never asked for: `nothing_to_ask`.
 */
export async function reconcileStudioDifference(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const operationId = "reconcileStudioDifference";
  const { difference_id: id } = request.params as { difference_id: string };
  const { reason } = request.body as { reason: string };
  const may = await deps.sql.begin(async (tx) => {
    const first = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const its = await differenceKept(tx, id);
    if (its === undefined) return { refusal: "NOT_FOUND" as const };
    const subject = await subjectOfDifference(tx, its);
    const { record: asked, now } = await lockSubject(tx, deps.clock, its, subject);
    const held = await lockDifference(tx, id);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    await record(tx, request, operator.userId, "difference.check", id, reason, now);
    const operatorId = operator.userId;
    if (held === undefined || held.settled || asked === null) return { said: "nothing_to_ask" as const, operatorId };
    if (asked.askedAt !== null && now.epochMicroseconds < later(asked.askedAt, ASKED_RECENTLY_MS))
      return { said: "asked_recently" as const, operatorId };
    await asked.ask(ASKED_RECENTLY_MS);
    await addDifferenceStep(tx, id, { kind: "asked", byOperator: operatorId, note: reason }, now);
    await changeDifference(tx, held, now, {});
    return { its, subject, operatorId };
  });
  if ("refusal" in may) return problem(reply, may.refusal);
  const heard: PartnerReply = "said" in may ? may.said : await askAbout(deps, may.its, may.subject, { ...may, reason });
  const { said, read } = await deps.sql.begin(async (tx) => {
    const none = "said" in may ? false : await unanswered(tx, deps, id, heard);
    return { said: none ? "unreachable" : heard, read: await readOne(tx, deps, id, viewerOf(request)) };
  });
  if (read === undefined) throw new Error("studio-differences: a difference went missing");
  const difference = await finish(deps, request, operationId, id)(read.value);
  return send(reply, 200, "studio", "StudioDifferenceCheck", { reply: said, difference });
}

/**
 * Whether the question got no answer, or none that can be read, as its history says: that it had none in time is written
 * there, unless an answer came meanwhile, or a statement settled it.
 */
async function unanswered(tx: Tx, deps: Pick<Deps, "clock">, id: string, heard: PartnerReply): Promise<boolean> {
  const held = await lockDifference(tx, id);
  const now = await deps.clock.sample(tx);
  const [last] = await tx<{ kind: string }[]>`
    SELECT kind FROM app.difference_event WHERE difference_id = ${id} AND kind IN ('asked', 'answered', 'no_answer')
    ORDER BY seq DESC LIMIT 1
  `;
  if (heard === "unreachable" && held !== undefined && !held.settled && last?.kind === "asked") {
    await addDifferenceStep(tx, id, { kind: "no_answer" }, now);
    await changeDifference(tx, held, now, {});
  }
  return heard === "unreachable" || last?.kind === "no_answer";
}

/** « Suivre » (followStudioDifference; spec §19): who sends it follows it from now, and says when they look again. */
export async function followStudioDifference(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { difference_id: id } = request.params as { difference_id: string };
  const { next_check_at: asked, note } = request.body as { next_check_at: string; note?: string };
  return step(deps, request, reply, undefined, {
    operationId: "followStudioDifference",
    run: async (tx, held, operatorId, now) => {
      if (held.settled) return { refusal: "STATE_CONFLICT" };
      const next = requestedInstant(asked);
      if (next === null || next <= now.epochMicroseconds || next > later(now, FOLLOWED_WITHIN_MS))
        return { refusal: "INVALID_REQUEST", facts: { param: "next_check_at" } };
      await changeDifference(tx, held, now, { assignee_id: operatorId, next_check_at: pgInstant(next) });
      const said = note === undefined ? {} : { note };
      await addDifferenceStep(tx, id, { kind: "followed", byOperator: operatorId, ...said }, now);
      await record(tx, request, operatorId, "difference.follow", id, null, now);
      return undefined;
    },
  });
}

/**
 * The partner's written answer, or another proof (addStudioDifferenceProofs; spec §16): the operator's own uploads, with a
 * note saying what they show, whether it's settled or not.
 */
export async function addStudioDifferenceProofs(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { difference_id: id } = request.params as { difference_id: string };
  const { proof_upload_ids: uploads, note } = request.body as {
    readonly proof_upload_ids: readonly string[];
    readonly note: string;
  };
  return keyedStep(deps, request, reply, {
    operationId: "addStudioDifferenceProofs",
    uploads,
    run: async (tx, held, operatorId, now) => {
      const refused = await proofsRefused(tx, request, uploads, now);
      if (refused !== undefined) return refused;
      const eventSeq = await addDifferenceStep(
        tx,
        id,
        { kind: "proof_added", proofs: uploads.length, byOperator: operatorId, note },
        now,
      );
      await attachDifferenceProofs(tx, id, uploads, { eventSeq, operatorId }, now);
      await changeDifference(tx, held, now, {});
      await record(tx, request, operatorId, "difference.add_proofs", id, null, now);
      return undefined;
    },
  });
}

/**
 * « Rendre cet argent » (giveBackStudioDifference; spec §17; F13; T35, T39, T43): once someone has looked into it, all that
 * a debit nobody asked for took, or one of another sum than asked, goes back to whoever paid it. The sum is the server's
 * (`give_back_xof`), and so one person starts it; the refund follows its own way.
 */
export async function giveBackStudioDifference(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { difference_id: id } = request.params as { difference_id: string };
  const { reason } = request.body as { reason: string };
  return keyedStep(deps, request, reply, {
    operationId: "giveBackStudioDifference",
    movesMoney: true,
    run: async (tx, held, operatorId, now) => {
      const row = await differenceRow(tx, id, now);
      if (mayGiveBack(row, await correcting(tx, row, now)) === null) return { refusal: "STATE_CONFLICT" };
      if (!(await giveBack(tx, held, { operatorId, reason }, now))) return { refusal: "STATE_CONFLICT" };
      await record(tx, request, operatorId, "difference.give_back", id, reason, now);
      return undefined;
    },
  });
}

/**
 * « Proposer un ajustement » (proposeStudioDifferenceCorrection; spec §16; FQ127; T43): one of its options, with why. It
 * moves nothing until another person approves it.
 */
export async function proposeStudioDifferenceCorrection(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { difference_id: id } = request.params as { difference_id: string };
  const { kind, reason } = request.body as { readonly kind: CorrectionKind; readonly reason: string };
  return keyedStep(deps, request, reply, {
    operationId: "proposeStudioDifferenceCorrection",
    movesMoney: true,
    run: async (tx, _held, operatorId, now) => {
      const made = await propose(tx, await differenceRow(tx, id, now), kind, { operatorId, reason }, now);
      if (made === null) return { refusal: "STATE_CONFLICT" };
      await record(tx, request, operatorId, "difference.propose_correction", id, reason, now);
      return undefined;
    },
  });
}

/** What a step on a difference is. */
interface Step {
  readonly operationId: string;
  /** The operator's own uploads it attaches: the last of its locks (T24). */
  readonly uploads?: readonly string[];
  /** Whether it moves the money of what the difference is about: that's then locked first, as its own words do (ADR-077). */
  readonly movesMoney?: boolean;
  readonly run: (tx: Tx, held: HeldDifference, operatorId: string, now: ServerNow) => Promise<Refused | undefined>;
}

/** A step under the caller's own key (T54): sent again, it answers what it did, to whoever still has the role. */
async function keyedStep(deps: Deps, request: FastifyRequest, reply: FastifyReply, its: Step): Promise<FastifyReply> {
  const { difference_id: id } = request.params as { difference_id: string };
  const { operationId } = its;
  const mayReplay = async (tx: Tx): Promise<Refusing> => {
    const operator = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    return (await differenceKept(tx, id)) === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(mayReplay);
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const callerId = actor?.kind === "studio" ? actor.userId : "";
  const hash = requestHash(request.method, request.url, request.body);
  return step(deps, request, reply, { callerId, operationId, key, hash, mayReplay }, its);
}

/**
 * A step on one, as one command (T54): the locks of what it's about when that moves, its own, the operator's uploads', then
 * the clock, the policy again and `If-Match`.
 */
async function step(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  receipt: Receipt | undefined,
  its: Step,
): Promise<FastifyReply> {
  const { difference_id: id } = request.params as { difference_id: string };
  const { operationId, uploads, movesMoney, run } = its;
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const first = studioActor(request, operationId, await deps.clock.sample(tx));
      if ("refusal" in first) return first;
      const before = movesMoney === true ? await differenceKept(tx, id) : undefined;
      if (before !== undefined) await lockSubject(tx, deps.clock, before, await subjectOfDifference(tx, before));
      const held = await lockDifference(tx, id);
      if (held === undefined) return { refusal: "NOT_FOUND" };
      await lockMyUploads(tx, first.userId, uploads);
      const now = await deps.clock.sample(tx);
      const operator = studioActor(request, operationId, now);
      if ("refusal" in operator) return operator;
      const expected = ifMatch(request.headers["if-match"]);
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      if (held.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: held.version } };
      const refused = await run(tx, held, operator.userId, now);
      if (refused !== undefined) return refused;
      const value = await studioDifference(tx, id, await differenceProofsOf(tx, id), viewerOf(request), now);
      return {
        ok: { status: receipt === undefined ? 200 : 201, audience: "studio", schema: "StudioDifference", value, now },
      };
    },
    finish(deps, request, operationId, id),
  );
}

// ---- Corrections.

/**
 * « Approuver » or « Refuser » (decideStudioCorrection; spec §16; FQ127; T40, T43): one correction, once. Approving is
 * another person's than its author, and does exactly what was shown, or nothing. Refusing is open to its author too.
 */
export async function decideStudioCorrection(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const operationId = "decideStudioCorrection";
  const { correction_id: id } = request.params as { correction_id: string };
  const { decision, note } = request.body as { readonly decision: "approve" | "refuse"; readonly note: string };
  const mayReplay = async (tx: Tx): Promise<Refusing> => {
    const operator = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    return (await correctedDifference(tx, id)) === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(mayReplay);
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const callerId = actor?.kind === "studio" ? actor.userId : "";
  const hash = requestHash(request.method, request.url, request.body);
  return runCommand(deps, reply, { callerId, operationId, key, hash, mayReplay }, async (tx): Promise<Outcome> => {
    const first = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const differenceId = await correctedDifference(tx, id);
    const before = differenceId === undefined ? undefined : await differenceKept(tx, differenceId);
    if (before === undefined) return { refusal: "NOT_FOUND" };
    // What it's about, then the difference, then the correction (ADR-077).
    const subject = await lockSubject(tx, deps.clock, before, await subjectOfDifference(tx, before));
    const difference = await lockDifference(tx, before.id);
    const held = await lockCorrection(tx, id);
    if (difference === undefined || held === undefined)
      throw new Error("studio-differences: a correction went missing");
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    const expected = ifMatch(request.headers["if-match"]);
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (held.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: held.version } };
    if (held.state === "outdated") return { refusal: "PREVIEW_STALE" };
    if (held.state !== "proposed") return { refusal: "STATE_CONFLICT" };
    const said = { operatorId: operator.userId, reason: note };
    // A role's refusal names nothing: this one says that it's the decision, of whoever proposed it.
    if (decision === "approve" && !mayApprove(viewerOf(request), held.by_operator, now))
      return { refusal: "FORBIDDEN", facts: { param: "decision" } };
    const row = await differenceRow(tx, difference.id, now);
    const may = await correcting(tx, row, now);
    if (may.proposed?.id !== id) return { refusal: "PREVIEW_STALE" };
    if (decision === "refuse") await refuse(tx, held, difference, said, now);
    else if (may.waitsFor !== null) return { refusal: "STATE_CONFLICT" };
    else await approve(tx, held, row, { difference, subject }, said, now);
    await record(
      tx,
      request,
      operator.userId,
      decision === "approve" ? "correction.approve" : "correction.refuse",
      id,
      note,
      now,
    );
    const nothingWaits = { offers: [], waitsFor: null, proposed: null };
    const value = (await correctionsOf(tx, difference.id, nothingWaits, viewerOf(request), now)).find(
      (each) => each["id"] === id,
    );
    if (value === undefined) throw new Error("studio-differences: a correction went missing");
    return { ok: { status: 201, audience: "studio", schema: "StudioCorrection", value, now } };
  });
}
