// S14's AI pages (the contract's getStudioAiModels and getStudioAiBudget; ai §12.1, §15.3, §17; FQ59,
// FQ63, FQ95, FQ98; docs/plans/stage-2a-budget.md): the models and prompt versions in use, for the admin,
// and the month's spending against its limit, for the admin and finance. Both read only: a change of model
// or prompt is a PR (ADR-047), and the limit a server setting. Neither names an account id, a token or an
// endpoint (T57). S01's line (`spendingLine`) is the overview's, for the same roles as the budget.

import { OPERATIONS } from "@monbro/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { basisPoints, highestCrossed, spendingAt, THRESHOLDS, type MonthSpending } from "./ai/budget.ts";
import { ACTIVE_MODELS, ACTIVE_PROMPTS } from "./ai/models.ts";
import { problem } from "./answers.ts";
import type { Actor } from "./authz/actor.ts";
import { GUEST } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import type { Deps } from "./deps.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant } from "./time/instants.ts";

const rolesOf = (id: string) => OPERATIONS.find((op) => op.id === id)?.studioRoles ?? [];
const BUDGET_ROLES = rolesOf("getStudioAiBudget");

export async function getStudioAiModels(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const actor = request.authenticated?.actor ?? GUEST;
  const now = await deps.sql.begin((tx) => deps.clock.sample(tx));
  const decision = decide(actor, { action: "studio.call", roles: rolesOf("getStudioAiModels") }, now);
  if (!decision.allowed) return problem(reply, decision.refusal);
  return send(reply, 200, "studio", "StudioAiModels", {
    models: ACTIVE_MODELS.map((m) => ({ role: m.role, provider: m.provider, model: m.model, since: m.since })),
    prompts: ACTIVE_PROMPTS.map((p) => ({
      mode: p.mode,
      prompt_version: p.promptVersion,
      response_version: p.responseVersion,
      since: p.since,
    })),
    server_time: contractInstant(now.epochMicroseconds),
  });
}

export async function getStudioAiBudget(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const actor = request.authenticated?.actor ?? GUEST;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const decision = decide(actor, { action: "studio.call", roles: BUDGET_ROLES }, now);
    if (!decision.allowed) return { refusal: decision.refusal };
    return { now, spending: await spendingAt(tx, now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  const { now, spending } = answer;
  const instant = (us: bigint | null) => (us === null ? undefined : contractInstant(us));
  const stoppedAt = spending.crossed[100];
  return send(reply, 200, "studio", "StudioAiSpending", {
    month: spending.month,
    limit_usd_micros: spending.limitUsdMicros,
    spent_usd_micros: spending.spentUsdMicros,
    used_basis_points: basisPoints(spending.spentUsdMicros, spending.limitUsdMicros),
    thresholds: THRESHOLDS.map((t) => ({ threshold: t, crossed_at: instant(spending.crossed[t]) })),
    stopped: stoppedAt !== null,
    stopped_at: instant(stoppedAt),
    resumes_at: contractInstant(spending.resumesAt),
    server_time: contractInstant(now.epochMicroseconds),
  });
}

/**
 * S01's line (FQ98): once the month of `now` crossed 50 %, its highest threshold and whether it stopped,
 * for an operator the budget's read allows (admin, finance); none for anyone else, and none below 50 %.
 */
export async function spendingLine(
  tx: postgres.TransactionSql,
  actor: Actor,
  now: ServerNow,
): Promise<{ readonly month: string; readonly threshold: 50 | 80 | 100; readonly stopped: boolean } | undefined> {
  if (!decide(actor, { action: "studio.call", roles: BUDGET_ROLES }, now).allowed) return undefined;
  const spending: MonthSpending = await spendingAt(tx, now);
  const threshold = highestCrossed(spending);
  if (threshold === null) return undefined;
  return { month: spending.month, threshold, stopped: spending.crossed[100] !== null };
}
