// « Signaler » a Plan d'achat (the contract's reportBuyingPlan; B33; spec §19; T6, T7, T12, T24, T46, T54; FQ186;
// docs/plans/stage-7-api.md sections 4 and 7): somebody says why Mon Bro should look at it. The plan stays as it is until
// Studio decides (./studio-buying-plans.ts), and nobody is told who reported it, nor that somebody did.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { buyingPlanSeenBy } from "./authz/buying-plans.ts";
import { idempotencyKey, outbox, requestHash, runCommand, type Outcome, type Receipt } from "./command.ts";
import { micros } from "./daily-prices.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { allowed } from "./pro.ts";
import { callerId } from "./reservations.ts";
import { accountTurn } from "./threads.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** The caller's report of the plan that waits for Studio, if they have one: its id, and when it came. */
async function waiting(tx: Tx, id: string, userId: string): Promise<{ id: string; us: string } | undefined> {
  const [report] = await tx<{ id: string; us: string }[]>`
    SELECT x.id, ${micros(tx, tx`x.created_at`)} AS us FROM app.buying_plan_report x
    WHERE x.buying_plan_id = ${id} AND x.user_id = ${userId} AND x.decision_id IS NULL`;
  return report;
}

/** Writes the report with its event; nothing when the same person's other one came first. */
async function write(
  tx: Tx,
  its: { readonly planId: string; readonly userId: string; readonly reason: string; readonly note: string | null },
  requestId: string,
  now: ServerNow,
): Promise<{ id: string; us: string } | undefined> {
  const id = newId("pap");
  const rows = await tx`
    INSERT INTO app.buying_plan_report (id, buying_plan_id, user_id, reason, note, created_at)
    VALUES (${id}, ${its.planId}, ${its.userId}, ${its.reason}, ${its.note}, ${pgInstant(now.epochMicroseconds)})
    ON CONFLICT (buying_plan_id, user_id) WHERE decision_id IS NULL DO NOTHING RETURNING 1`;
  if (rows.length === 0) return undefined;
  await outbox(tx, {
    type: "buying_plan.reported",
    aggregateType: "buying_plan",
    aggregateId: its.planId,
    // A report changes nothing of the plan: it's still as it was published.
    aggregateVersion: 1,
    requestId,
    now,
    payload: { buying_plan_id: its.planId, report_id: id },
  });
  return { id, us: now.epochMicroseconds.toString() };
}

/**
 * Reports a plan (reportBuyingPlan), under its key (T54), for anyone signed in. The account's turn at the limit first,
 * before anything is looked up; then a plan the caller can't read, NOT_FOUND (T7); their own, FORBIDDEN; one Mon Bro
 * removed, which only those in it still read, STATE_CONFLICT. Somebody's second report while the first waits is the first.
 * The plan is shared, as by those who join it, so a report comes before a decision or after it.
 */
export async function reportBuyingPlan(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { buying_plan_id: id } = request.params as { buying_plan_id: string };
  const { reason, note } = request.body as { reason: string; note?: string };
  const reporter = async (tx: Tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const { userId } = who.person;
    const [plan] = await tx<{ creator_id: string; removed: boolean }[]>`
      SELECT b.creator_id, b.state = 'removed' AS removed FROM app.buying_plan b
      WHERE b.id = ${id} AND ${buyingPlanSeenBy(tx, { id: tx`b.id`, state: tx`b.state` }, userId)}`;
    if (plan === undefined) return { refusal: "NOT_FOUND" } as const;
    const other = await allowed(deps, tx, request, { action: "buying_plan.report", creatorId: plan.creator_id }, false);
    if ("refusal" in other) return other;
    return plan.removed ? ({ refusal: "STATE_CONFLICT" } as const) : { userId, now: who.now };
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const found = await deps.sql.begin(reporter);
    if ("refusal" in found) return problem(reply, found.refusal, "facts" in found ? found.facts : undefined);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt: Receipt = {
    callerId: callerId(request),
    operationId: "reportBuyingPlan",
    key,
    hash: requestHash(request.method, request.url, request.body),
    // The report is the caller's own, and its answer says nothing of the plan: whoever reported this one reads it again,
    // whatever became of it. For any other the same is asked first, so a key sent again elsewhere tells nothing (T7).
    mayReplay: async (tx) => {
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      if ("refusal" in who) return who;
      const [reported] = await tx`
        SELECT 1 FROM app.buying_plan_report WHERE buying_plan_id = ${id} AND user_id = ${who.person.userId} LIMIT 1`;
      if (reported !== undefined) return undefined;
      const found = await reporter(tx);
      return "refusal" in found ? found : undefined;
    },
  };
  const turn = await accountTurn(deps, request, receipt, "buying_plan_reports");
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // Who it's for before the plan is held, so that somebody refused makes nobody wait; then again under it (T1).
    const first = await reporter(tx);
    if ("refusal" in first) return first;
    await tx`SELECT 1 FROM app.buying_plan WHERE id = ${id} FOR SHARE`;
    const who = await reporter(tx);
    if ("refusal" in who) return who;
    const { userId, now } = who;
    const its = { planId: id, userId, reason, note: note ?? null };
    // Two at once from the same person: the second waits for the first's row, then reads it.
    const report =
      (await waiting(tx, id, userId)) ?? (await write(tx, its, request.id, now)) ?? (await waiting(tx, id, userId));
    if (report === undefined) throw new Error("buying-plan-reports: a report was there, then gone");
    const value = { id: report.id, received_at: contractInstant(BigInt(report.us)) };
    return { ok: { status: 201, audience: "self", schema: "ReportReceipt", value, now } };
  });
}
