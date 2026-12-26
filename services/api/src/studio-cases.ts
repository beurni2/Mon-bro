// What Mon Bro writes in a case about money, apart from its words to the buyer (the contract's writeToStudioCaseShop,
// promiseStudioCaseNews and addStudioCaseProofs; S07; spec §17, §19; FQ71, FQ128; ADR-057; T1, T9, T14, T24, T46, T54;
// docs/plans/stage-4-disputes.md). Each locks the case `FOR UPDATE`, first of all, then its order, then the uploads; the
// clock and the policy after them.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { audit, ifMatch, outbox, runCommand, type Outcome } from "./command.ts";
import { MONEY_CASES } from "./authz/decide.ts";
import type { Deps } from "./deps.ts";
import type { Refused } from "./pro.ts";
import { sideCaseOf, sideOf, writeToSide } from "./shop-side.ts";
import { attachProofs, proofsRefused } from "./studio-proofs.ts";
import { caseOperator, finishForOperator, mayAsk, studioCase, studioReceipt } from "./studio-support.ts";
import { studioActor } from "./studio-verification.ts";
import { addEvent, bumpCase, bumpFollowing, lockCaseAndOrder, type LockedCase } from "./support-cases.ts";
import type { ServerNow } from "./time/clock.ts";
import { later, pgInstant, requestedInstant } from "./time/instants.ts";
import { lockMyUploads } from "./uploads.ts";

type Tx = postgres.TransactionSql;

/** How far ahead a date for news may be. */
const NEWS_WITHIN_MS = 30 * 24 * 3_600_000;

interface Step {
  readonly operationId: string;
  /** What it did, for the audit trail, unless `run` writes it there. */
  readonly action?:
    | "support_case.decide"
    | "support_case.write_to_shop"
    | "support_case.promise_news"
    | "support_case.answer_shop_appeal"
    | "support_case.propose_correction"
    | "support_case.add_proofs";
  readonly reason?: string;
  /** What it locks after the case and its order, when it moves that money (ADR-077). */
  readonly lock?: (tx: Tx) => Promise<void>;
  /** The operator's own uploads it attaches: the last of its locks (T24). */
  readonly uploads?: readonly string[];
  /** What it does, under the case's lock: a refusal, or the case one version up. */
  readonly run: (tx: Tx, held: LockedCase, operatorId: string, now: ServerNow) => Promise<Refused | number>;
}

/** One step on a case, as one command (T54), for those who read its kind (FQ71): what it did is in the audit trail. */
export async function stepOnCase(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  { operationId, action, reason, lock, uploads, run }: Step,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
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
      const held = await lockCaseAndOrder(tx, caseId);
      if (held === undefined) return { refusal: "NOT_FOUND" };
      await lock?.(tx);
      await lockMyUploads(tx, first.userId, uploads);
      const now = await deps.clock.sample(tx);
      const operator = caseOperator(request, operationId, held.kind, now);
      if ("refusal" in operator) return operator;
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      if (held.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: held.version } };
      const version = await run(tx, held, operator.userId, now);
      if (typeof version !== "number") return version;
      if (action !== undefined)
        await audit(tx, {
          actorId: operator.userId,
          action,
          targetType: "support_case",
          targetId: caseId,
          reason: reason ?? null,
          requestId: request.id,
          now,
        });
      const value = await studioCase(tx, deps, request, caseId, now);
      return { ok: { status: 201, audience: "studio", schema: "StudioSupportCase", value, now } };
    },
    finishForOperator(deps, request, operationId, caseId),
  );
}

/**
 * A message to the shop, or a question with its two days (writeToStudioCaseShop): on a case with a shop's side, while
 * the shop can answer in its own and no question waits, else STATE_CONFLICT; and so for a question where a decision waits
 * for the partner, since it may be applied before the shop's two days (FQ128). In a case that follows what the shop owes,
 * the words land in the shop's only one, and both of Studio's move. Its buyer reads nothing of it, and isn't told (T9).
 */
export async function writeToStudioCaseShop(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const words = request.body as { readonly text: string; readonly question: boolean };
  return stepOnCase(deps, request, reply, {
    operationId: "writeToStudioCaseShop",
    action: "support_case.write_to_shop",
    run: async (tx, held, operatorId, now) => {
      if (words.question && held.decision_waits) return { refusal: "STATE_CONFLICT" };
      const its = await sideCaseOf(tx, caseId);
      const side = await sideOf(tx, its);
      if (side === undefined || !mayAsk(side, its !== caseId)) return { refusal: "STATE_CONFLICT" };
      await writeToSide(tx, side, { ...words, operatorId, requestId: request.id }, now);
      if (its !== caseId) await bumpCase(tx, its, now);
      else await bumpFollowing(tx, caseId, now);
      return bumpCase(tx, caseId, now);
    },
  });
}

/**
 * « Prochaine nouvelle à l'acheteur le… » (promiseStudioCaseNews; spec §19): on a case its buyer opened about a payment
 * and not resolved, else STATE_CONFLICT; after now and within thirty days (T1). The buyer reads it, and is told.
 */
export async function promiseStudioCaseNews(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const promised = requestedInstant((request.body as { readonly next_news_at: string }).next_news_at);
  return stepOnCase(deps, request, reply, {
    operationId: "promiseStudioCaseNews",
    action: "support_case.promise_news",
    run: async (tx, held, operatorId, now) => {
      if (held.kind !== "payment_problem" || held.state === "resolved") return { refusal: "STATE_CONFLICT" };
      if (
        promised === null ||
        promised <= now.epochMicroseconds ||
        promised > later(now.epochMicroseconds, NEWS_WITHIN_MS)
      )
        return { refusal: "INVALID_REQUEST", facts: { param: "next_news_at" } };
      const nextNewsAt = pgInstant(promised);
      await addEvent(tx, caseId, { kind: "news_promised", text: null, photos: 0, operatorId, nextNewsAt }, now);
      const version = await bumpCase(tx, caseId, now, tx`next_news_at = ${nextNewsAt}`);
      await outbox(tx, {
        type: "support_case.updated",
        aggregateType: "support_case",
        aggregateId: caseId,
        aggregateVersion: version,
        requestId: request.id,
        now,
        payload: { case_id: caseId },
      });
      return version;
    },
  });
}

/**
 * The partner's written answer, or another proof (addStudioCaseProofs; spec §17): the operator's own uploads, with a note
 * saying what they show, on a case about money, resolved or not; any other STATE_CONFLICT. Studio's alone: neither its
 * buyer nor its shop reads anything of it (T9).
 */
export async function addStudioCaseProofs(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const { proof_upload_ids: ids, note } = request.body as {
    readonly proof_upload_ids: readonly string[];
    readonly note: string;
  };
  return stepOnCase(deps, request, reply, {
    operationId: "addStudioCaseProofs",
    action: "support_case.add_proofs",
    uploads: ids,
    run: async (tx, held, operatorId, now) => {
      if (!MONEY_CASES.includes(held.kind)) return { refusal: "STATE_CONFLICT" };
      const refused = await proofsRefused(tx, request, ids, now);
      if (refused !== undefined) return refused;
      const step = { kind: "note", text: note, photos: 0, proofs: ids.length, operatorId };
      const eventPosition = await addEvent(tx, caseId, step, now);
      await attachProofs(tx, caseId, ids, { eventPosition, operatorId }, now);
      return bumpCase(tx, caseId, now);
    },
  });
}
