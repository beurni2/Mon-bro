// The month's AI spending (ai §15.3, §17; FQ63, FQ95, FQ98; T1, T68, T69; migration 0037;
// docs/plans/stage-2a-budget.md). Every model call, and every answer the validated cache gives instead, is
// a usage row: counts, versions, the outcome and its cost in whole micro-dollars, never what was said or
// whose it was (T68). A cost is charged to its month, in UTC, under the month row's lock, taken last after
// every other lock its transaction holds (ADR-061), the time read after it (T1): each of the 50, 80 and
// 100 % thresholds is crossed once, at the charge that crossed it, and the 100 % crossing stops every
// model call until the next month starts, which `app.ai_available` reads (T69). The limit is a server
// setting a PR changes (FQ63: US$25 a month). The alerts reach the founder in Studio alone (FQ98).

import type postgres from "postgres";
import { newId } from "../ids.ts";
import type { Clock, ServerNow } from "../time/clock.ts";
import { pgInstant } from "../time/instants.ts";
import { costOf, type ActiveModel, type AiMode } from "./models.ts";

/** FQ63: US$25 a month, in micro-dollars (FQ95). */
export const MONTHLY_LIMIT_USD_MICROS = 25_000_000;
export const THRESHOLDS = [50, 80, 100] as const;
export type Threshold = (typeof THRESHOLDS)[number];

export type UsageOutcome = "ok" | "error" | "timeout" | "policy_reject" | "cache_hit";

export interface Usage {
  /** The guidance mode; none for the catalog's indexing, which only embeds. */
  readonly mode: AiMode | null;
  readonly model: ActiveModel;
  /** A language call's prompt and response versions; none for the other roles. */
  readonly versions: { readonly prompt: number; readonly response: number } | null;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly audioMs: number;
  readonly latencyMs: number;
  readonly outcome: UsageOutcome;
}

export interface MonthSpending {
  readonly month: string;
  readonly limitUsdMicros: number;
  readonly spentUsdMicros: number;
  /** Each threshold's first crossing this month, in epoch microseconds, or null. */
  readonly crossed: Readonly<Record<Threshold, bigint | null>>;
  /** The next month's start, in epoch microseconds: when inference resumes after a stop. */
  readonly resumesAt: bigint;
}

/** The month, in UTC (Africa/Ouagadougou's time is UTC), of epoch microseconds: "2026-12". */
export function monthOf(us: bigint): string {
  return new Date(Number(us / 1000n)).toISOString().slice(0, 7);
}

/** The start of the month after `us`'s, in UTC, in epoch microseconds. */
export function nextMonthStart(us: bigint): bigint {
  const at = new Date(Number(us / 1000n));
  return BigInt(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1)) * 1000n;
}

/** Spent over the limit, in hundredths of a percent, rounded down: 4 700 is 47 %. */
export function basisPoints(spent: number, limit: number): number {
  return Number((BigInt(spent) * 10_000n) / BigInt(limit));
}

/** The highest threshold this month crossed, or null below 50 %. */
export function highestCrossed(spending: MonthSpending): Threshold | null {
  return [...THRESHOLDS].reverse().find((t) => spending.crossed[t] !== null) ?? null;
}

/** The row of each call recorded: the same call recorded again, its first transaction's end unknown, is charged once. */
const ROWS = new WeakMap<Usage, string>();

/**
 * Records one call or cache answer, and charges its cost to its month. Takes the month row's lock when there
 * is a cost to charge, then reads the server's time (T1), so a usage row's time is never before its month's
 * last change. Answers the month as it stands after the charge, and the thresholds this charge crossed. A `usage`
 * already recorded charges nothing more.
 */
export async function recordUsage(
  tx: postgres.TransactionSql,
  clock: Clock,
  usage: Usage,
): Promise<{ readonly costUsdMicros: number; readonly spending: MonthSpending; readonly crossed: Threshold[] }> {
  const cost =
    usage.outcome === "cache_hit"
      ? 0
      : costOf(usage.model, {
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          audioMs: usage.audioMs,
        });
  const id = ROWS.get(usage) ?? newId("aiu");
  ROWS.set(usage, id);
  const { now, month } = cost > 0 ? await lockMonth(tx, clock) : await readMonth(tx, await clock.sample(tx));
  const recorded = await tx`
    INSERT INTO app.ai_usage (id, mode, role, provider, model, prompt_version, response_version, input_tokens,
                              output_tokens, audio_ms, latency_ms, outcome, cost_usd_micros, at)
    VALUES (${id}, ${usage.mode}, ${usage.model.role}, ${usage.model.provider}, ${usage.model.model},
            ${usage.versions?.prompt ?? null}, ${usage.versions?.response ?? null}, ${usage.inputTokens},
            ${usage.outputTokens}, ${usage.audioMs}, ${usage.latencyMs}, ${usage.outcome}, ${cost},
            ${pgInstant(now.epochMicroseconds)})
    ON CONFLICT (id) DO NOTHING`;
  if (cost === 0 || recorded.count === 0) return { costUsdMicros: 0, spending: month, crossed: [] };
  const spent = month.spentUsdMicros + cost;
  const crossed = THRESHOLDS.filter((t) => month.crossed[t] === null && spent * 100 >= month.limitUsdMicros * t);
  const at = pgInstant(now.epochMicroseconds);
  // Under the month's lock its row's crossings are `month.crossed`: COALESCE keeps one set before.
  const newly = (t: Threshold) => (crossed.includes(t) ? at : null);
  const updated = await tx`
    UPDATE app.ai_budget_month
    SET spent_usd_micros = ${spent}, changed_at = ${at},
        crossed_50_at = COALESCE(crossed_50_at, ${newly(50)}::timestamptz),
        crossed_80_at = COALESCE(crossed_80_at, ${newly(80)}::timestamptz),
        crossed_100_at = COALESCE(crossed_100_at, ${newly(100)}::timestamptz)
    WHERE month = ${month.month}`;
  if (updated.count !== 1) throw new Error(`ai: the month ${month.month} wasn't charged`);
  const after = { ...month.crossed };
  for (const t of crossed) after[t] = now.epochMicroseconds;
  return { costUsdMicros: cost, spending: { ...month, spentUsdMicros: spent, crossed: after }, crossed };
}

/** The month of `now`, the server's time, as Studio shows it; a month with no row has spent nothing. */
export async function spendingAt(tx: postgres.TransactionSql, now: ServerNow): Promise<MonthSpending> {
  return (await readMonth(tx, now)).month;
}

interface MonthRow {
  month: string;
  limit_usd_micros: string;
  spent_usd_micros: string;
  crossed_50_us: string | null;
  crossed_80_us: string | null;
  crossed_100_us: string | null;
}

const columns = (tx: postgres.TransactionSql) => tx`
  month, limit_usd_micros::text, spent_usd_micros::text,
  (EXTRACT(EPOCH FROM crossed_50_at) * 1000000)::int8::text AS crossed_50_us,
  (EXTRACT(EPOCH FROM crossed_80_at) * 1000000)::int8::text AS crossed_80_us,
  (EXTRACT(EPOCH FROM crossed_100_at) * 1000000)::int8::text AS crossed_100_us`;

function spendingOf(month: string, at: bigint, row: MonthRow | undefined): MonthSpending {
  const micros = (value: string | null) => (value === null ? null : BigInt(value));
  return {
    month,
    limitUsdMicros: row ? Number(row.limit_usd_micros) : MONTHLY_LIMIT_USD_MICROS,
    spentUsdMicros: row ? Number(row.spent_usd_micros) : 0,
    crossed: {
      50: micros(row?.crossed_50_us ?? null),
      80: micros(row?.crossed_80_us ?? null),
      100: micros(row?.crossed_100_us ?? null),
    },
    resumesAt: nextMonthStart(at),
  };
}

/** The month of `now`, read without a lock. */
async function readMonth(tx: postgres.TransactionSql, now: ServerNow) {
  const month = monthOf(now.epochMicroseconds);
  const [row] = await tx<MonthRow[]>`SELECT ${columns(tx)} FROM app.ai_budget_month WHERE month = ${month}`;
  return { now, month: spendingOf(month, now.epochMicroseconds, row) };
}

/**
 * The month of the server's time, its row made if it has none and locked, then the time read again (T1). A
 * month that turned between the two reads is locked in turn, the later after the earlier, so two charges
 * never wait on each other in opposite orders.
 */
async function lockMonth(tx: postgres.TransactionSql, clock: Clock) {
  let opened = await clock.sample(tx);
  for (;;) {
    const month = monthOf(opened.epochMicroseconds);
    await tx`
      INSERT INTO app.ai_budget_month (month, limit_usd_micros, spent_usd_micros, created_at, changed_at)
      VALUES (${month}, ${MONTHLY_LIMIT_USD_MICROS}, 0, ${pgInstant(opened.epochMicroseconds)},
              ${pgInstant(opened.epochMicroseconds)})
      ON CONFLICT (month) DO NOTHING`;
    const [row] = await tx<MonthRow[]>`
      SELECT ${columns(tx)} FROM app.ai_budget_month WHERE month = ${month} FOR UPDATE`;
    if (row === undefined) throw new Error(`ai: the month ${month} has no row to charge`);
    const now = await clock.sample(tx);
    if (monthOf(now.epochMicroseconds) === month) return { now, month: spendingOf(month, now.epochMicroseconds, row) };
    opened = now;
  }
}
