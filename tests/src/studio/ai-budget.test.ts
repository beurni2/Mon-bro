// S14's AI pages and S01's spending line (the contract's getStudioAiModels, getStudioAiBudget and
// getStudioOverview's `ai_spending`; ai §12.1, §15.3, §17; FQ59, FQ63, FQ95, FQ98; T1, T6, T9, T24, T57, T69;
// ADR-061; docs/plans/stage-2a-budget.md): the models and prompt versions in use for the admin alone; the
// month's spending for the admin and finance, each threshold crossed once, at the charge that crossed it,
// the stop at 100 % and the next month from nothing; charges at once counted one after the other under the
// month's lock, taken last; the line on S01 from 50 %, never for support. A month's row is the whole
// database's, so each test charges a month of its own, far from every other test's clock, and the file
// takes its rows away at the end.
import type { LightMyRequestResponse } from "fastify";
import {
  MONTHLY_LIMIT_USD_MICROS,
  monthOf,
  nextMonthStart,
  recordUsage,
  type ActiveModel,
  type FakeClock,
  type Usage,
} from "@monbro/api/testing";
import { afterAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { call, operator } from "../geography/places.ts";

const kit = makeKit();
const FIRST = "2100-01";
const months: string[] = [];

afterAll(async () => {
  // A month and its usage are kept for good; the tests' own go, with the triggers that keep them held off.
  await kit.sql.begin(async (tx) => {
    await tx`ALTER TABLE app.ai_budget_month DISABLE TRIGGER ai_budget_month_kept`;
    await tx`DELETE FROM app.ai_budget_month WHERE month = ANY(${months})`;
    await tx`ALTER TABLE app.ai_budget_month ENABLE TRIGGER ai_budget_month_kept`;
    await tx`ALTER TABLE app.ai_usage DISABLE TRIGGER ai_usage_kept`;
    await tx`DELETE FROM app.ai_usage WHERE to_char(at AT TIME ZONE 'UTC', 'YYYY-MM') = ANY(${months})`;
    await tx`ALTER TABLE app.ai_usage ENABLE TRIGGER ai_usage_kept`;
  });
  await kit.close();
});

/** A priced language model, a dollar per thousand tokens in, so 12 500 tokens are half the month's limit. */
const PRICED: ActiveModel = {
  role: "language",
  provider: "cloudflare_workers_ai",
  model: "@cf/test/priced",
  since: "2026-12-19T00:00:00Z",
  prices: { inputPer1k: 1_000_000, outputPer1k: 0, perAudioSecond: 0 },
};
const FAKE: ActiveModel = {
  ...PRICED,
  provider: "fake",
  model: "fake",
  prices: { inputPer1k: 0, outputPer1k: 0, perAudioSecond: 0 },
};

const call1 = (inputTokens: number, terms: Partial<Usage> = {}): Usage => ({
  mode: "individual_search",
  model: PRICED,
  versions: { prompt: 1, response: 1 },
  inputTokens,
  outputTokens: 0,
  audioMs: 0,
  latencyMs: 140,
  outcome: "ok",
  ...terms,
});

const charge = (
  inputTokens: number,
  terms: Partial<Usage> = {},
  clock: Parameters<typeof recordUsage>[1] = kit.clock,
) => kit.sql.begin((tx) => recordUsage(tx, clock, call1(inputTokens, terms)));

const iso = (us: bigint) => new Date(Number(us / 1000n)).toISOString();
/** The contract's instant, as the API writes it: UTC to the millisecond. */
const instant = (at: string) => new Date(at).toISOString();

/** The kit's clock at 10:00 UTC on a month's first day that no test charged yet, which it answers. */
async function freshMonth(): Promise<string> {
  const [row] = await kit.sql<{ last: string | null }[]>`
    SELECT max(month) AS last FROM app.ai_budget_month WHERE month >= ${FIRST} AND month < '9000-01'`;
  const last = [row?.last ?? null, months.at(-1) ?? null]
    .filter((m): m is string => m !== null)
    .sort()
    .at(-1);
  const month =
    last === undefined ? FIRST : monthOf(nextMonthStart(BigInt(Date.parse(`${last}-01T00:00:00Z`)) * 1000n));
  months.push(month);
  kit.clock.set(`${month}-01T10:00:00Z`);
  return month;
}

/** Studio's admin, finance and support, signed in at the clock's time now. */
async function staff(): Promise<{ admin: string; finance: string; support: string }> {
  const admin = await operator(kit, "admin");
  const finance = await operator(kit, "finance");
  const support = await operator(kit, "support");
  return { admin: admin.access, finance: finance.access, support: support.access };
}

const budget = (token: string | undefined) => call(kit, "GET", "/v1/studio/ai/budget", token);
const overview = (token: string | undefined) => call(kit, "GET", "/v1/studio/overview", token);
const body = (answer: LightMyRequestResponse): Json => {
  expect(answer.statusCode, answer.body).toBe(200);
  return answer.json<Json>();
};
const line = async (token: string) => body(await overview(token))["ai_spending"];

describe("getStudioAiModels", () => {
  it("shows the models and prompt versions in use to the admin alone, never an account, a token or an endpoint", async () => {
    const { admin, finance, support } = await staff();
    const answer = await call(kit, "GET", "/v1/studio/ai/models", admin);
    expect(answer.statusCode, answer.body).toBe(200);
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    const shown = answer.json<Json>();
    expect(shown).toEqual({
      models: [
        { role: "language", provider: "fake", model: "fake", since: "2026-12-19T00:00:00Z" },
        { role: "embedding", provider: "fake", model: "fake", since: "2026-12-19T00:00:00Z" },
        { role: "speech", provider: "fake", model: "fake", since: "2026-12-19T00:00:00Z" },
      ],
      prompts: [
        { mode: "individual_search", prompt_version: 5, response_version: 4, since: "2026-12-24T08:00:00Z" },
        { mode: "merchant_product_selection", prompt_version: 5, response_version: 4, since: "2026-12-24T08:00:00Z" },
        { mode: "merchant_private_offer", prompt_version: 1, response_version: 1, since: "2026-12-19T00:00:00Z" },
        { mode: "daily_price_search", prompt_version: 1, response_version: 4, since: "2026-12-25T01:00:00Z" },
        {
          mode: "merchant_offering_plan_creation",
          prompt_version: 2,
          response_version: 4,
          since: "2026-12-28T21:00:00Z",
        },
      ],
      server_time: instant(iso(kit.clock.peek().epochMicroseconds)),
    });
    for (const token of [finance, support]) {
      const refused = await call(kit, "GET", "/v1/studio/ai/models", token);
      expect(refused.statusCode).toBe(403);
      expect(refused.json<Json>()["code"]).toBe("FORBIDDEN");
    }
    expect((await call(kit, "GET", "/v1/studio/ai/models", undefined)).statusCode).toBe(401);
  });
});

describe("getStudioAiBudget and S01's line", () => {
  it("reads a month with nothing charged as nothing spent, for the admin and finance, never support", async () => {
    const month = await freshMonth();
    const { admin, finance, support } = await staff();
    // Signing in moved the clock on a little, within the month.
    const now = kit.clock.peek().epochMicroseconds;
    expect(monthOf(now)).toBe(month);
    const next = nextMonthStart(now);
    for (const token of [admin, finance]) {
      expect(body(await budget(token))).toEqual({
        month,
        limit_usd_micros: MONTHLY_LIMIT_USD_MICROS,
        spent_usd_micros: 0,
        used_basis_points: 0,
        thresholds: [{ threshold: 50 }, { threshold: 80 }, { threshold: 100 }],
        stopped: false,
        resumes_at: instant(iso(next)),
        server_time: instant(iso(now)),
      });
      expect(await line(token)).toBeUndefined();
    }
    const refused = await budget(support);
    expect(refused.statusCode).toBe(403);
    expect(refused.json<Json>()["code"]).toBe("FORBIDDEN");
    expect((await budget(undefined)).statusCode).toBe(401);
    // Reading opens no month.
    const rows = await kit.sql`SELECT 1 FROM app.ai_budget_month WHERE month = ${month}`;
    expect(rows).toHaveLength(0);
  });

  it("crosses each threshold once, at the charge that crossed it, and stops the month at 100 %", async () => {
    const month = await freshMonth();
    const { admin, finance, support } = await staff();
    const signedIn = kit.clock.peek().epochMicroseconds;
    const at = (minutes: number) => iso(signedIn + BigInt(minutes) * 60_000_000n);
    // Just under half: nothing crossed, no line.
    expect((await charge(12_499)).crossed).toEqual([]);
    expect(await line(admin)).toBeUndefined();
    kit.clock.set(at(1));
    const half = await charge(1);
    expect(half.costUsdMicros).toBe(1_000);
    expect(half.crossed).toEqual([50]);
    for (const token of [admin, finance]) expect(await line(token)).toEqual({ month, threshold: 50, stopped: false });
    // Support's overview never carries it.
    expect(body(await overview(support))).not.toHaveProperty("ai_spending");
    kit.clock.set(at(2));
    expect((await charge(7_500)).crossed).toEqual([80]);
    expect(await line(finance)).toEqual({ month, threshold: 80, stopped: false });
    kit.clock.set(at(3));
    const full = await charge(5_000);
    expect(full.crossed).toEqual([100]);
    expect(full.spending.spentUsdMicros).toBe(MONTHLY_LIMIT_USD_MICROS);
    // A call already under way when the month stopped is still counted, and moves no crossing.
    kit.clock.set(at(4));
    const after = await charge(1_000);
    expect(after.crossed).toEqual([]);
    for (const token of [admin, finance]) {
      expect(await line(token)).toEqual({ month, threshold: 100, stopped: true });
      expect(body(await budget(token))).toEqual({
        month,
        limit_usd_micros: 25_000_000,
        spent_usd_micros: 26_000_000,
        used_basis_points: 10_400,
        thresholds: [
          { threshold: 50, crossed_at: instant(at(1)) },
          { threshold: 80, crossed_at: instant(at(2)) },
          { threshold: 100, crossed_at: instant(at(3)) },
        ],
        stopped: true,
        stopped_at: instant(at(3)),
        resumes_at: instant(iso(nextMonthStart(BigInt(Date.parse(at(4))) * 1000n))),
        server_time: instant(at(4)),
      });
    }
    expect(body(await overview(support))).not.toHaveProperty("ai_spending");
    // Every call and its cost, the month's spend their sum.
    const [sum] = await kit.sql<{ n: number; cost: string }[]>`
      SELECT count(*)::int AS n, sum(cost_usd_micros)::text AS cost FROM app.ai_usage
      WHERE to_char(at AT TIME ZONE 'UTC', 'YYYY-MM') = ${month}`;
    expect(sum).toEqual({ n: 5, cost: "26000000" });
  });

  it("crosses every threshold a single charge passes at that charge's time", async () => {
    const month = await freshMonth();
    const { admin } = await staff();
    const crossed = await charge(21_000);
    expect(crossed.crossed).toEqual([50, 80]);
    const shown = body(await budget(admin));
    const now = instant(iso(kit.clock.peek().epochMicroseconds));
    expect(shown["thresholds"]).toEqual([
      { threshold: 50, crossed_at: now },
      { threshold: 80, crossed_at: now },
      { threshold: 100 },
    ]);
    expect(shown["used_basis_points"]).toBe(8_400);
    expect(await line(admin)).toEqual({ month, threshold: 80, stopped: false });
  });

  it("charges the next month from nothing once it starts, and the line goes with the month", async () => {
    const month = await freshMonth();
    expect((await charge(25_000)).crossed).toEqual([50, 80, 100]);
    const resumes = nextMonthStart(BigInt(Date.parse(`${month}-01T10:00:00Z`)) * 1000n);
    // Signed in ten minutes before the month ends, which signing in moves on a little; a millisecond before
    // its end, it's still stopped.
    kit.clock.set(new Date(Number(resumes / 1000n) - 10 * 60_000));
    const { admin, finance } = await staff();
    kit.clock.set(new Date(Number(resumes / 1000n) - 1));
    expect(await line(admin)).toEqual({ month, threshold: 100, stopped: true });
    kit.clock.set(iso(resumes));
    const next = monthOf(resumes);
    months.push(next);
    for (const token of [admin, finance]) {
      expect(await line(token)).toBeUndefined();
      const shown = body(await budget(token));
      expect(shown).toMatchObject({ month: next, spent_usd_micros: 0, stopped: false });
      expect(shown).not.toHaveProperty("stopped_at");
    }
    const charged = await charge(100);
    expect(charged.spending.month).toBe(next);
    expect(charged.spending.spentUsdMicros).toBe(100_000);
    // The month before keeps what it spent and when it stopped.
    const [kept] = await kit.sql<{ spent: string; stopped: boolean }[]>`
      SELECT spent_usd_micros::text AS spent, crossed_100_at IS NOT NULL AS stopped
      FROM app.ai_budget_month WHERE month = ${month}`;
    expect(kept).toEqual({ spent: "25000000", stopped: true });
  });

  it("counts two charges at once one after the other, under the month's lock, the second crossing what it crossed", async () => {
    const month = await freshMonth();
    for (const opened of [false, true]) {
      // First a month with no row yet, both charges making it; then the month's row there.
      let second: Promise<Awaited<ReturnType<typeof charge>>> | undefined;
      const first = await kit.sql.begin(async (tx) => {
        const answer = await recordUsage(tx, kit.clock, call1(opened ? 1_000 : 7_500));
        second = charge(opened ? 1_000 : 7_500);
        for (let look = 0; ; look += 1) {
          const [row] = await kit.sql<{ waiting: number }[]>`
            SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
            WHERE datname = pg_catalog.current_database() AND wait_event_type = 'Lock'
              AND query LIKE '%app.ai_budget_month%'`;
          if ((row?.waiting ?? 0) > 0) break;
          if (look === 250) throw new Error("ai-budget: the second charge never waited on the month");
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        return answer;
      });
      if (second === undefined) throw new Error("ai-budget: the second charge didn't start");
      const then = await second;
      expect(then.spending.spentUsdMicros).toBe(first.spending.spentUsdMicros + then.costUsdMicros);
      if (!opened) {
        expect(first.crossed).toEqual([]);
        expect(then.crossed).toEqual([50]);
      }
    }
    const [row] = await kit.sql<{ spent: string }[]>`
      SELECT spent_usd_micros::text AS spent FROM app.ai_budget_month WHERE month = ${month}`;
    expect(row?.spent).toBe("17000000");
  });

  it("charges a call recorded again once, its first transaction's end unknown (ADR-061)", async () => {
    const month = await freshMonth();
    const call = call1(1_000);
    const record = () => kit.sql.begin((tx) => recordUsage(tx, kit.clock, call));
    // Undone, it charged nothing; then it's charged, and never again.
    await expect(
      kit.sql.begin(async (tx) => {
        await recordUsage(tx, kit.clock, call);
        throw new Error("undone");
      }),
    ).rejects.toThrow("undone");
    expect(await record()).toMatchObject({ costUsdMicros: 1_000_000, spending: { spentUsdMicros: 1_000_000 } });
    expect(await record()).toMatchObject({ costUsdMicros: 0, spending: { spentUsdMicros: 1_000_000 }, crossed: [] });
    // Another call like it is another charge.
    expect((await charge(1_000)).spending).toMatchObject({ month, spentUsdMicros: 2_000_000 });
  });

  it("charges a month that turned while its charge waited for the month's lock to the month it turned to", async () => {
    const month = await freshMonth();
    const resumes = nextMonthStart(BigInt(Date.parse(`${month}-01T10:00:00Z`)) * 1000n);
    const next = monthOf(resumes);
    months.push(next);
    kit.clock.set(new Date(Number(resumes / 1000n) - 1));
    // The month turns between the charge's first reading of the clock and its reading after the lock.
    let first = true;
    const turning = {
      sample: async (tx: Parameters<FakeClock["sample"]>[0]) => {
        const now = await kit.clock.sample(tx);
        if (first) {
          first = false;
          kit.clock.set(iso(resumes));
        }
        return now;
      },
      wall: (tx: Parameters<FakeClock["wall"]>[0]) => kit.clock.wall(tx),
    };
    const charged = await charge(2_000, {}, turning);
    expect(charged.spending.month).toBe(next);
    const rows = await kit.sql<{ month: string; spent: string }[]>`
      SELECT month, spent_usd_micros::text AS spent FROM app.ai_budget_month WHERE month IN (${month}, ${next})
      ORDER BY month`;
    expect(rows).toEqual([
      { month, spent: "0" },
      { month: next, spent: "2000000" },
    ]);
    const [used] = await kit.sql<{ at: string }[]>`
      SELECT to_char(at AT TIME ZONE 'UTC', 'YYYY-MM') AS at FROM app.ai_usage
      WHERE to_char(at AT TIME ZONE 'UTC', 'YYYY-MM') IN (${month}, ${next})`;
    expect(used?.at).toBe(next);
  });

  it("charges nothing for the test adapter or the cache's answer, and opens no month for them", async () => {
    const month = await freshMonth();
    const fake = await charge(50_000, { model: FAKE });
    const cached = await charge(50_000, { outcome: "cache_hit" });
    for (const answer of [fake, cached]) {
      expect(answer.costUsdMicros).toBe(0);
      expect(answer.crossed).toEqual([]);
      expect(answer.spending.spentUsdMicros).toBe(0);
    }
    expect(await kit.sql`SELECT 1 FROM app.ai_budget_month WHERE month = ${month}`).toHaveLength(0);
    const rows = await kit.sql<{ provider: string; outcome: string; cost: string }[]>`
      SELECT provider, outcome, cost_usd_micros::text AS cost FROM app.ai_usage
      WHERE to_char(at AT TIME ZONE 'UTC', 'YYYY-MM') = ${month} ORDER BY provider`;
    expect(rows).toEqual([
      { provider: "cloudflare_workers_ai", outcome: "cache_hit", cost: "0" },
      { provider: "fake", outcome: "ok", cost: "0" },
    ]);
  });
});
