// S13's AI overview (the contract's getStudioAiUsage; ai §17; cat §13.3; FQ95; T1, T6, T9, T68;
// docs/plans/stage-2a-studio-ai.md section 2): a period's usage rows counted for Studio's admin and finance,
// never support: the live providers' calls and cache answers in `total`, `by_mode` and `by_model`, the test
// adapter's apart, every model's in `rows`; each median and 95th percentile by nearest rank from the
// group's own calls, cache answers left out; the cache's share over a language model's answers alone; a
// period from its start included up to its end excluded. The usage rows are the whole database's, so each
// test plants its rows in months of its own, far from every other test's clock, and the file takes them
// away at the end.
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { call, operator } from "../geography/places.ts";
import { randomId } from "../random.ts";

const kit = makeKit();
const FIRST = "2400-01";
const months: string[] = [];
let next = FIRST;

const monthAfter = (month: string): string => {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return number === 12 ? `${String(year + 1)}-01` : `${String(year)}-${String(number + 1).padStart(2, "0")}`;
};

beforeAll(async () => {
  // A run that stopped before its end left its rows: start after them.
  const [row] = await kit.sql<{ last: string | null }[]>`
    SELECT max(to_char(at AT TIME ZONE 'UTC', 'YYYY-MM')) AS last FROM app.ai_usage
    WHERE at >= '2400-01-01T00:00:00Z' AND at < '2500-01-01T00:00:00Z'`;
  if (row?.last) next = monthAfter(row.last);
});

afterAll(async () => {
  await kit.sql.begin(async (tx) => {
    await tx`ALTER TABLE app.ai_usage DISABLE TRIGGER ai_usage_kept`;
    await tx`DELETE FROM app.ai_usage WHERE to_char(at AT TIME ZONE 'UTC', 'YYYY-MM') = ANY(${months})`;
    await tx`ALTER TABLE app.ai_usage ENABLE TRIGGER ai_usage_kept`;
  });
  await kit.close();
});

/** Three months no test used, oldest first; the clock at 10:00 UTC on the last one's 15th. */
function freshMonths(): readonly [string, string, string] {
  const taken: [string, string, string] = [next, monthAfter(next), monthAfter(monthAfter(next))];
  next = monthAfter(taken[2]);
  months.push(...taken);
  kit.clock.set(`${taken[2]}-15T10:00:00Z`);
  return taken;
}

/** A month no test used; the clock at 10:00 UTC on its 15th. */
const freshMonth = (): string => freshMonths()[2];

type Role = "language" | "embedding" | "speech";
type Outcome = "ok" | "error" | "timeout" | "policy_reject" | "cache_hit";
interface Row {
  readonly mode: string | null;
  readonly role: Role;
  readonly model: string;
  readonly latency: number;
  readonly at: string;
  readonly outcome?: Outcome;
  readonly input?: number;
  readonly output?: number;
  readonly audioMs?: number;
  readonly cost?: number;
}

async function plant(rows: readonly Row[]): Promise<void> {
  for (const r of rows) {
    const provider = r.model === "fake" ? "fake" : "cloudflare_workers_ai";
    const version = r.role === "language" ? 1 : null;
    await kit.sql`
      INSERT INTO app.ai_usage (id, mode, role, provider, model, prompt_version, response_version, input_tokens,
                                output_tokens, audio_ms, latency_ms, outcome, cost_usd_micros, at)
      VALUES (${randomId("aiu")}, ${r.mode}, ${r.role}, ${provider}, ${r.model}, ${version}, ${version},
              ${r.input ?? 0}, ${r.output ?? 0}, ${r.audioMs ?? 0}, ${r.latency}, ${r.outcome ?? "ok"},
              ${r.cost ?? 0}, ${r.at}::timestamptz)`;
  }
}

/** Studio's admin, finance and support, signed in at the clock's time now. */
async function staff(): Promise<{ admin: string; finance: string; support: string }> {
  const admin = await operator(kit, "admin");
  const finance = await operator(kit, "finance");
  const support = await operator(kit, "support");
  return { admin: admin.access, finance: finance.access, support: support.access };
}

const usage = (token: string | undefined, period: string) =>
  call(kit, "GET", `/v1/studio/ai/usage?period=${period}`, token);
const body = (answer: LightMyRequestResponse): Json => {
  expect(answer.statusCode, answer.body).toBe(200);
  return answer.json<Json>();
};
const iso = (us: bigint) => new Date(Number(us / 1000n)).toISOString();

/** A group's figures as the contract writes them: zeros but for those given. */
const figures = (given: Record<string, number> = {}) => ({
  requests: 0,
  input_tokens: 0,
  output_tokens: 0,
  audio_seconds: 0,
  cache_hits: 0,
  errors: 0,
  policy_rejects: 0,
  cost_usd_micros: 0,
  ...given,
});

const LANG = "@cf/test/lang";
const EMBED = "@cf/test/embed";
// "Z" comes before "e" in code points, after it in French order.
const ZEMBED = "@cf/test/Zembed";
const SPEECH = "@cf/test/speech";

describe("getStudioAiUsage", () => {
  it("reads a period with no use as nothing, for the admin and finance, never support or a guest", async () => {
    const month = freshMonth();
    const { admin, finance, support } = await staff();
    for (const token of [admin, finance]) {
      const answer = await usage(token, "this_month");
      expect(answer.headers["cache-control"]).toBe("private, no-store");
      const shown = body(answer);
      expect(shown).toEqual({
        period: "this_month",
        from: `${month}-01T00:00:00.000Z`,
        to: shown["server_time"],
        total: figures(),
        by_mode: [],
        by_model: [],
        rows: [],
        server_time: shown["server_time"],
      });
    }
    const refused = await usage(support, "this_month");
    expect(refused.statusCode).toBe(403);
    expect(refused.json<Json>()["code"]).toBe("FORBIDDEN");
    expect((await usage(undefined, "this_month")).statusCode).toBe(401);
  });

  it("counts calls and cache answers by mode, role and model, the test adapter apart, latencies by nearest rank from the calls", async () => {
    const month = freshMonth();
    const at = `${month}-15T09:00:00Z`;
    await plant([
      // Trouve-moi ça: four language calls and a cache answer, an embedding, the test adapter's call.
      {
        mode: "individual_search",
        role: "language",
        model: LANG,
        latency: 100,
        input: 1000,
        output: 50,
        cost: 1000,
        at,
      },
      {
        mode: "individual_search",
        role: "language",
        model: LANG,
        latency: 200,
        input: 2000,
        output: 60,
        cost: 2000,
        at,
      },
      { mode: "individual_search", role: "language", model: LANG, latency: 300, outcome: "error", at },
      {
        mode: "individual_search",
        role: "language",
        model: LANG,
        latency: 400,
        outcome: "policy_reject",
        input: 500,
        output: 10,
        cost: 500,
        at,
      },
      { mode: "individual_search", role: "language", model: LANG, latency: 5, outcome: "cache_hit", at },
      { mode: "individual_search", role: "embedding", model: EMBED, latency: 50, input: 30, cost: 3, at },
      // The session's words embedded already: a cache hit, in no call, latency or share.
      { mode: "individual_search", role: "embedding", model: EMBED, latency: 0, outcome: "cache_hit", at },
      { mode: "individual_search", role: "language", model: "fake", latency: 10, input: 100, output: 5, at },
      // Mes produits: speech, one call timed out.
      { mode: "merchant_product_selection", role: "speech", model: SPEECH, latency: 900, audioMs: 1500, cost: 15, at },
      {
        mode: "merchant_product_selection",
        role: "speech",
        model: SPEECH,
        latency: 8000,
        outcome: "timeout",
        audioMs: 500,
        at,
      },
      // The private offer: the test adapter's alone, a call and a cache answer.
      { mode: "merchant_private_offer", role: "language", model: "fake", latency: 20, input: 80, output: 4, at },
      { mode: "merchant_private_offer", role: "language", model: "fake", latency: 2, outcome: "cache_hit", at },
      // The catalog's indexing: two live models and the test adapter.
      { mode: null, role: "embedding", model: EMBED, latency: 60, input: 300, cost: 30, at },
      { mode: null, role: "embedding", model: ZEMBED, latency: 70, input: 200, cost: 20, at },
      { mode: null, role: "embedding", model: "fake", latency: 1, input: 50, at },
    ]);
    const { admin } = await staff();
    const shown = body(await usage(admin, "this_month"));
    const live = { provider: "cloudflare_workers_ai" };
    const fake = { provider: "fake", model: "fake" };
    expect(shown).toEqual({
      period: "this_month",
      from: `${month}-01T00:00:00.000Z`,
      to: shown["server_time"],
      // The calls' latencies: 50, 60, 70, 100, 200, 300, 400, 900, 8000; the cache answer's 5 left out.
      total: {
        ...figures({
          requests: 9,
          input_tokens: 4030,
          output_tokens: 120,
          audio_seconds: 2,
          cache_hits: 2,
          errors: 2,
          policy_rejects: 1,
          cost_usd_micros: 3568,
        }),
        latency_median_ms: 200,
        latency_p95_ms: 8000,
        cache_share_basis_points: 2000,
      },
      by_mode: [
        {
          mode: "individual_search",
          ...figures({
            requests: 5,
            input_tokens: 3530,
            output_tokens: 120,
            cache_hits: 2,
            errors: 1,
            policy_rejects: 1,
            cost_usd_micros: 3503,
          }),
          latency_median_ms: 200,
          latency_p95_ms: 400,
          cache_share_basis_points: 2000,
        },
        {
          mode: "merchant_product_selection",
          ...figures({ requests: 2, audio_seconds: 2, errors: 1, cost_usd_micros: 15 }),
          latency_median_ms: 900,
          latency_p95_ms: 8000,
        },
        // No item for the private offer: the test adapter's alone. The indexing has no mode, and no share.
        {
          ...figures({ requests: 2, input_tokens: 500, cost_usd_micros: 50 }),
          latency_median_ms: 60,
          latency_p95_ms: 70,
        },
      ],
      by_model: [
        {
          role: "language",
          ...live,
          model: LANG,
          ...figures({
            requests: 4,
            input_tokens: 3500,
            output_tokens: 120,
            cache_hits: 1,
            errors: 1,
            policy_rejects: 1,
            cost_usd_micros: 3500,
          }),
          latency_median_ms: 200,
          latency_p95_ms: 400,
          cache_share_basis_points: 2000,
        },
        {
          role: "embedding",
          ...live,
          model: ZEMBED,
          ...figures({ requests: 1, input_tokens: 200, cost_usd_micros: 20 }),
          latency_median_ms: 70,
          latency_p95_ms: 70,
        },
        {
          role: "embedding",
          ...live,
          model: EMBED,
          ...figures({ requests: 2, input_tokens: 330, cache_hits: 1, cost_usd_micros: 33 }),
          latency_median_ms: 50,
          latency_p95_ms: 60,
        },
        {
          role: "speech",
          ...live,
          model: SPEECH,
          ...figures({ requests: 2, audio_seconds: 2, errors: 1, cost_usd_micros: 15 }),
          latency_median_ms: 900,
          latency_p95_ms: 8000,
        },
      ],
      test_adapter: {
        ...figures({ requests: 3, input_tokens: 230, output_tokens: 9, cache_hits: 1 }),
        latency_median_ms: 10,
        latency_p95_ms: 20,
      },
      rows: [
        {
          mode: "individual_search",
          role: "language",
          ...live,
          model: LANG,
          ...figures({
            requests: 4,
            input_tokens: 3500,
            output_tokens: 120,
            cache_hits: 1,
            errors: 1,
            policy_rejects: 1,
            cost_usd_micros: 3500,
          }),
          latency_median_ms: 200,
          latency_p95_ms: 400,
        },
        {
          mode: "individual_search",
          role: "language",
          ...fake,
          ...figures({ requests: 1, input_tokens: 100, output_tokens: 5 }),
          latency_median_ms: 10,
          latency_p95_ms: 10,
        },
        {
          mode: "individual_search",
          role: "embedding",
          ...live,
          model: EMBED,
          ...figures({ requests: 1, input_tokens: 30, cache_hits: 1, cost_usd_micros: 3 }),
          latency_median_ms: 50,
          latency_p95_ms: 50,
        },
        {
          mode: "merchant_product_selection",
          role: "speech",
          ...live,
          model: SPEECH,
          ...figures({ requests: 2, audio_seconds: 2, errors: 1, cost_usd_micros: 15 }),
          latency_median_ms: 900,
          latency_p95_ms: 8000,
        },
        {
          mode: "merchant_private_offer",
          role: "language",
          ...fake,
          ...figures({ requests: 1, input_tokens: 80, output_tokens: 4, cache_hits: 1 }),
          latency_median_ms: 20,
          latency_p95_ms: 20,
        },
        {
          role: "embedding",
          ...live,
          model: ZEMBED,
          ...figures({ requests: 1, input_tokens: 200, cost_usd_micros: 20 }),
          latency_median_ms: 70,
          latency_p95_ms: 70,
        },
        {
          role: "embedding",
          ...live,
          model: EMBED,
          ...figures({ requests: 1, input_tokens: 300, cost_usd_micros: 30 }),
          latency_median_ms: 60,
          latency_p95_ms: 60,
        },
        {
          role: "embedding",
          ...fake,
          ...figures({ requests: 1, input_tokens: 50 }),
          latency_median_ms: 1,
          latency_p95_ms: 1,
        },
      ],
      server_time: shown["server_time"],
    });
    // Last month had none of it.
    expect(body(await usage(admin, "last_month"))["rows"]).toEqual([]);
  });

  it("gives a mode of cache answers alone no latency, and its share as the whole", async () => {
    const month = freshMonth();
    const at = `${month}-15T09:00:00Z`;
    await plant([
      { mode: "individual_search", role: "language", model: LANG, latency: 3, outcome: "cache_hit", at },
      { mode: "individual_search", role: "language", model: LANG, latency: 4, outcome: "cache_hit", at },
    ]);
    const { finance } = await staff();
    const shown = body(await usage(finance, "today"));
    expect(shown["total"]).toEqual({ ...figures({ cache_hits: 2 }), cache_share_basis_points: 10_000 });
    expect(shown["by_mode"]).toEqual([
      { mode: "individual_search", ...figures({ cache_hits: 2 }), cache_share_basis_points: 10_000 },
    ]);
    expect(shown).not.toHaveProperty("test_adapter");
  });

  it("lists the modes in the contract's order, the indexing last, whatever their names' order", async () => {
    const month = freshMonth();
    const at = `${month}-15T09:00:00Z`;
    const used = (mode: string | null, role: Role): Row => ({
      mode,
      role,
      model: role === "language" ? LANG : EMBED,
      latency: 10,
      at,
    });
    await plant([
      used(null, "embedding"),
      used("merchant_private_offer", "language"),
      used("merchant_product_selection", "language"),
      used("individual_search", "embedding"),
    ]);
    const { admin } = await staff();
    const shown = body(await usage(admin, "today"));
    const modes = (key: string) => (shown[key] as Json[]).map((item) => item["mode"] ?? null);
    const order = ["individual_search", "merchant_product_selection", "merchant_private_offer", null];
    expect(modes("by_mode")).toEqual(order);
    expect(modes("rows")).toEqual(order);
  });

  it("counts each period from its start included to its end excluded, in UTC", async () => {
    const [before, last, month] = freshMonths();
    const lastDay = new Date(Date.parse(`${month}-01T00:00:00Z`) - 1).toISOString().slice(0, 10);
    const beforeLast = new Date(Date.parse(`${last}-01T00:00:00Z`) - 1).toISOString().slice(0, 10);
    expect(beforeLast.slice(0, 7)).toBe(before);
    // Each row's input tokens a bit of its own, so a period's sum says which rows it counted.
    const row = (input: number, at: string): Row => ({
      mode: "individual_search",
      role: "language",
      model: LANG,
      latency: 100,
      input,
      at,
    });
    await plant([
      row(1, `${month}-15T00:00:00Z`), // today's first instant
      row(2, `${month}-14T23:59:59.999999Z`), // yesterday's last
      row(4, `${month}-09T00:00:00Z`), // the last 7 days' first instant
      row(8, `${month}-08T23:59:59.999999Z`), // before them
      row(16, `${month}-01T00:00:00Z`), // this month's first instant
      row(32, `${lastDay}T23:59:59.999999Z`), // last month's last
      row(64, `${last}-01T00:00:00Z`), // last month's first
      row(128, `${beforeLast}T23:59:59.999999Z`), // the month before
      row(256, `${month}-15T10:30:00Z`), // after now
    ]);
    const { admin } = await staff();
    const counted = async (period: string) => {
      const shown = body(await usage(admin, period));
      return { from: shown["from"], to: shown["to"], tokens: (shown["total"] as Json)["input_tokens"] };
    };
    const now = iso(kit.clock.peek().epochMicroseconds);
    const today = await counted("today");
    expect(today).toEqual({ from: `${month}-15T00:00:00.000Z`, to: today.to, tokens: 1 });
    expect(Date.parse(today.to as string)).toBeGreaterThanOrEqual(Date.parse(now));
    expect(await counted("last_7_days")).toMatchObject({ from: `${month}-09T00:00:00.000Z`, tokens: 7 });
    expect(await counted("this_month")).toMatchObject({ from: `${month}-01T00:00:00.000Z`, tokens: 31 });
    expect(await counted("last_month")).toEqual({
      from: `${last}-01T00:00:00.000Z`,
      to: `${month}-01T00:00:00.000Z`,
      tokens: 96,
    });
  });

  it("refuses a period that isn't one of the four, naming it", async () => {
    freshMonth();
    const { admin } = await staff();
    for (const url of ["/v1/studio/ai/usage?period=yesterday", "/v1/studio/ai/usage"]) {
      const refused = await call(kit, "GET", url, admin);
      expect(refused.statusCode, refused.body).toBe(422);
      expect(refused.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "period" });
    }
  });
});
