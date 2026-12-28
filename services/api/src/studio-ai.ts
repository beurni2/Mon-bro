// S14's AI pages (the contract's getStudioAiModels and getStudioAiBudget; ai §12.1, §15.3, §17; FQ59,
// FQ63, FQ95, FQ98; docs/plans/stage-2a-budget.md): the models and prompt versions in use, for the admin,
// and the month's spending against its limit, for the admin and finance. Both read only: a change of model
// or prompt is a PR (ADR-047), and the limit a server setting. Neither names an account id, a token or an
// endpoint (T57). S01's line (`spendingLine`) is the overview's, for the same roles as the budget. S13's AI
// overview (getStudioAiUsage; ai §17; cat §13.3; docs/plans/stage-2a-studio-ai.md section 2) counts the usage
// rows over a period, for the admin and finance: aggregates alone, never a session, a person or what was
// said (T68).

import { OPERATIONS } from "@monbro/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { basisPoints, highestCrossed, spendingAt, THRESHOLDS, type MonthSpending } from "./ai/budget.ts";
import { ACTIVE_MODELS, ACTIVE_PROMPTS } from "./ai/models.ts";
import { cacheShareOf, figuresOf, periodBounds, type UsagePeriod, type UsageSums } from "./ai/usage.ts";
import { problem } from "./answers.ts";
import type { Actor } from "./authz/actor.ts";
import { GUEST } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import type { Deps } from "./deps.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

const rolesOf = (id: string) => OPERATIONS.find((op) => op.id === id)?.studioRoles ?? [];
const BUDGET_ROLES = rolesOf("getStudioAiBudget");
const USAGE_ROLES = rolesOf("getStudioAiUsage");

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

/** The contract's orders: AiMode's, with the catalog's indexing (no mode) last, and AiRole's. */
const MODES = [
  "individual_search",
  "merchant_product_selection",
  "merchant_private_offer",
  "daily_price_search",
  "merchant_offering_plan_creation",
] as const;
const ROLES = ["language", "embedding", "speech"] as const;

/** A group of the period's rows: which grouping it is (GROUPING's bits), its keys and its sums. */
interface UsageGroup extends UsageSums {
  readonly grouping_set: number;
  readonly live: boolean;
  readonly mode: string | null;
  readonly role: string | null;
  readonly provider: string | null;
  readonly model: string | null;
}

// GROUPING(live, mode, role, provider, model): a bit set for each key the group sums over, `model` lowest.
const WHOLE = 0b01111;
const BY_MODE = 0b00111;
const BY_MODEL = 0b01000;
const BY_ROW = 0b00000;

const NOTHING: UsageSums = {
  requests: "0",
  input_tokens: "0",
  output_tokens: "0",
  audio_ms: "0",
  cache_hits: "0",
  errors: "0",
  policy_rejects: "0",
  latency_median_ms: null,
  latency_p95_ms: null,
  cost_usd_micros: "0",
  language_calls: "0",
  language_hits: "0",
};

const modeRank = (mode: string | null): number => (mode === null ? MODES.length : MODES.indexOf(mode as never));
const roleRank = (role: string | null): number => ROLES.indexOf(role as never);
const codePoints = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const byModel = (a: UsageGroup, b: UsageGroup): number =>
  roleRank(a.role) - roleRank(b.role) ||
  codePoints(a.provider ?? "", b.provider ?? "") ||
  codePoints(a.model ?? "", b.model ?? "");

export async function getStudioAiUsage(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const actor = request.authenticated?.actor ?? GUEST;
  const { period } = request.query as { period: UsagePeriod };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const decision = decide(actor, { action: "studio.call", roles: USAGE_ROLES }, now);
    if (!decision.allowed) return { refusal: decision.refusal };
    // To the millisecond, as the answer's `to` says it, so a row is counted exactly when `to` says so.
    const bounds = periodBounds(period, (now.epochMicroseconds / 1000n) * 1000n);
    // One pass over the period's rows: each grouping's figures, its medians and 95th percentiles from its
    // own calls (a cache answer is no call), never from another grouping's.
    const groups = await tx<UsageGroup[]>`
      WITH period AS (
        SELECT mode, role, provider, model, input_tokens, output_tokens, audio_ms, latency_ms, outcome,
               cost_usd_micros, provider <> 'fake' AS live
        FROM app.ai_usage
        WHERE at >= ${pgInstant(bounds.fromUs)}::timestamptz AND at < ${pgInstant(bounds.toUs)}::timestamptz
      )
      SELECT GROUPING(live, mode, role, provider, model) AS grouping_set, live, mode, role, provider, model,
             (count(*) FILTER (WHERE outcome <> 'cache_hit'))::text AS requests,
             COALESCE(sum(input_tokens), 0)::text AS input_tokens,
             COALESCE(sum(output_tokens), 0)::text AS output_tokens,
             COALESCE(sum(audio_ms), 0)::text AS audio_ms,
             (count(*) FILTER (WHERE outcome = 'cache_hit'))::text AS cache_hits,
             (count(*) FILTER (WHERE outcome IN ('error', 'timeout')))::text AS errors,
             (count(*) FILTER (WHERE outcome = 'policy_reject'))::text AS policy_rejects,
             (percentile_disc(0.5) WITHIN GROUP (ORDER BY latency_ms)
                FILTER (WHERE outcome <> 'cache_hit'))::text AS latency_median_ms,
             (percentile_disc(0.95) WITHIN GROUP (ORDER BY latency_ms)
                FILTER (WHERE outcome <> 'cache_hit'))::text AS latency_p95_ms,
             COALESCE(sum(cost_usd_micros), 0)::text AS cost_usd_micros,
             (count(*) FILTER (WHERE role = 'language' AND outcome <> 'cache_hit'))::text AS language_calls,
             (count(*) FILTER (WHERE role = 'language' AND outcome = 'cache_hit'))::text AS language_hits
      FROM period
      GROUP BY GROUPING SETS ((live), (live, mode), (live, role, provider, model), (live, mode, role, provider, model))`;
    return { now, bounds, groups };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  const { now, bounds, groups } = answer;
  const of = (grouping: number, live: boolean) => groups.filter((g) => g.grouping_set === grouping && g.live === live);
  const withShare = (sums: UsageSums) => {
    const share = cacheShareOf(sums);
    return { ...figuresOf(sums), ...(share === undefined ? {} : { cache_share_basis_points: share }) };
  };
  const testAdapter = of(WHOLE, false)[0];
  const rows = groups
    .filter((g) => g.grouping_set === BY_ROW)
    .sort((a, b) => modeRank(a.mode) - modeRank(b.mode) || byModel(a, b));
  return send(reply, 200, "studio", "StudioAiUsage", {
    period,
    from: contractInstant(bounds.fromUs),
    to: contractInstant(bounds.toUs),
    total: withShare(of(WHOLE, true)[0] ?? NOTHING),
    by_mode: of(BY_MODE, true)
      .sort((a, b) => modeRank(a.mode) - modeRank(b.mode))
      .map((g) => ({ ...(g.mode === null ? {} : { mode: g.mode }), ...withShare(g) })),
    by_model: of(BY_MODEL, true)
      .sort(byModel)
      .map((g) => ({ role: g.role, provider: g.provider, model: g.model, ...withShare(g) })),
    ...(testAdapter === undefined ? {} : { test_adapter: figuresOf(testAdapter) }),
    rows: rows.map((g) => ({
      ...(g.mode === null ? {} : { mode: g.mode }),
      role: g.role,
      provider: g.provider,
      model: g.model,
      ...figuresOf(g),
    })),
    server_time: contractInstant(now.epochMicroseconds),
  });
}
