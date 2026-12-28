// Studio's decisions of two people about our accounts, but for a difference's proposal (./studio-differences.ts): who bears
// a payment the partner took back, proposed on its case; and the approval or the refusal of any correction (the contract's
// proposeStudioCaseCorrection and decideStudioCorrection; S07, S12; spec §16, §17, §19; F13; T1, T7, T24, T40, T43, T54;
// FQ71, FQ127; ADR-057, ADR-077; docs/plans/stage-4-corrections.md). Finance and administration alone.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import {
  approveForCase,
  correctingCase,
  lockTakenBack,
  proposeForCase,
  refuseForCase,
  type CaseCorrectionKind,
} from "./case-corrections.ts";
import { audit, idempotencyKey, ifMatch, requestHash, runCommand, type Outcome, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import {
  correctionAbout,
  correctionsOf,
  lockCorrection,
  mayApprove,
  NOTHING_TO_CORRECT,
  type Correcting,
  type HeldCorrection,
  type Said,
} from "./money/correction-records.ts";
import { approve, correcting, refuse } from "./money/corrections.ts";
import { differenceRow } from "./money/difference-reads.ts";
import { differenceKept, lockDifference, lockSubject, subjectOfDifference } from "./money/difference-subjects.ts";
import { moneyOfCase, moneyOfDifference, ownMoney } from "./money/whose.ts";
import { stepOnCase } from "./studio-cases.ts";
import { viewerOf } from "./studio-support.ts";
import { studioActor } from "./studio-verification.ts";
import { bumpCase, lockCaseAndOrder } from "./support-cases.ts";
import type { ServerNow } from "./time/clock.ts";

type Tx = postgres.TransactionSql;

/**
 * Who bears a payment the partner took back (proposeStudioCaseCorrection; spec §17; FQ127; T43): one of the case's
 * options, with why, and what its shop will read. It moves nothing, and the shop reads nothing, until another person
 * approves it. A case that has none answers STATE_CONFLICT.
 */
export async function proposeStudioCaseCorrection(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const body = request.body as {
    readonly kind: CaseCorrectionKind;
    readonly reason: string;
    readonly shop_message: string;
  };
  const { kind, reason, shop_message: shopMessage } = body;
  return stepOnCase(deps, request, reply, {
    operationId: "proposeStudioCaseCorrection",
    action: "support_case.propose_correction",
    reason,
    lock: (tx) => lockTakenBack(tx, deps.clock, caseId),
    run: async (tx, _held, operatorId, now) =>
      (await proposeForCase(tx, caseId, kind, { operatorId, reason, shopMessage }, now))
        ? bumpCase(tx, caseId, now)
        : { refusal: "STATE_CONFLICT" },
  });
}

/** What a correction is about, its locks held: what two people may do about it, and what each answer then does. */
interface Settling {
  readonly may: (now: ServerNow) => Promise<Correcting>;
  readonly refuse: (its: HeldCorrection, by: Said, now: ServerNow) => Promise<void>;
  readonly approve: (its: HeldCorrection, by: Said, now: ServerNow) => Promise<void>;
}

/** What the difference is about, then the difference (ADR-077). */
async function settlingDifference(tx: Tx, deps: Deps, id: string): Promise<Settling> {
  const before = await differenceKept(tx, id);
  if (before === undefined) throw new Error("studio-corrections: a difference went missing");
  const subject = await lockSubject(tx, deps.clock, before, await subjectOfDifference(tx, before));
  const difference = await lockDifference(tx, id);
  if (difference === undefined) throw new Error("studio-corrections: a difference went missing");
  return {
    may: async (now) => correcting(tx, await differenceRow(tx, id, now), now),
    refuse: (its, by, now) => refuse(tx, its, difference, by, now),
    approve: async (its, by, now) =>
      approve(tx, its, await differenceRow(tx, id, now), { difference, subject }, by, now),
  };
}

/** The case, its order, then the payment it's about (ADR-057, ADR-077). */
async function settlingCase(tx: Tx, deps: Deps, caseId: string, requestId: string): Promise<Settling> {
  await lockCaseAndOrder(tx, caseId);
  await lockTakenBack(tx, deps.clock, caseId);
  return {
    may: (now) => correctingCase(tx, caseId, now),
    refuse: (its, by, now) => refuseForCase(tx, caseId, its, by, now),
    approve: (its, by, now) => approveForCase(tx, caseId, its, by, requestId, now),
  };
}

/**
 * « Approuver » or « Refuser » (decideStudioCorrection; spec §16; FQ127; T40, T43): one correction, once. Approving is
 * another person's than its author, and does exactly what was shown, or nothing. Refusing is open to its author too.
 * Neither is for whoever has a part in that money (FQ150).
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
    return (await correctionAbout(tx, id)) === undefined ? { refusal: "NOT_FOUND" } : undefined;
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
    const about = await correctionAbout(tx, id);
    if (about === undefined) return { refusal: "NOT_FOUND" };
    // What it's about, then itself (ADR-077).
    const its =
      "case" in about
        ? await settlingCase(tx, deps, about.case, request.id)
        : await settlingDifference(tx, deps, about.difference);
    const held = await lockCorrection(tx, id);
    if (held === undefined) throw new Error("studio-corrections: a correction went missing");
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    const viewer = viewerOf(request);
    const money = "case" in about ? await moneyOfCase(tx, about.case) : await moneyOfDifference(tx, about.difference);
    const own = await ownMoney(tx, viewer, money, "correction_id", now);
    if (own !== undefined) return own;
    const expected = ifMatch(request.headers["if-match"]);
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (held.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: held.version } };
    if (held.state === "outdated") return { refusal: "PREVIEW_STALE" };
    if (held.state !== "proposed") return { refusal: "STATE_CONFLICT" };
    const said = { operatorId: operator.userId, reason: note };
    // A role's refusal names nothing: this one says that it's the decision, of whoever proposed it.
    if (decision === "approve" && !mayApprove(viewer, held.by_operator, now))
      return { refusal: "FORBIDDEN", facts: { param: "decision" } };
    const may = await its.may(now);
    if (may.proposed?.id !== id) return { refusal: "PREVIEW_STALE" };
    if (decision === "refuse") await its.refuse(held, said, now);
    else if (may.waitsFor !== null) return { refusal: "STATE_CONFLICT" };
    else await its.approve(held, said, now);
    await audit(tx, {
      actorId: operator.userId,
      action: decision === "approve" ? "correction.approve" : "correction.refuse",
      targetType: "correction",
      targetId: id,
      reason: note,
      requestId: request.id,
      now,
    });
    const value = (await correctionsOf(tx, about, NOTHING_TO_CORRECT, { actor: viewer, hasPart: false }, now)).find(
      (each) => each["id"] === id,
    );
    if (value === undefined) throw new Error("studio-corrections: a correction went missing");
    return { ok: { status: 201, audience: "studio", schema: "StudioCorrection", value, now } };
  });
}
