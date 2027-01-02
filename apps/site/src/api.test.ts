// The site's reads of W03's two operations (src/api.ts) and its settings (src/config.ts): nothing sent
// but `Accept`, an unknown, an unpublished and a malformed id alike (T7, T16), and every other
// answer, a broken one or none in time, "Service indisponible".
import { statusOf } from "@monbro/contracts";
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { describe, expect, it, vi } from "vitest";

import { readBuyingPlan, readOffers, readRecording, readReviews, readStorefront, recordVisit } from "./api.ts";
import { apiUrl, MOCK_API_URL, storagePrefix } from "./config.ts";
import { contentSecurityPolicy } from "./headers.ts";

const API = "https://api.example";
/** Settings as the server's environment holds them. */
const env = (values: Readonly<Record<string, string | undefined>>) => values as unknown as NodeJS.ProcessEnv;
const ENV = env({
  NODE_ENV: "production",
  MONBRO_API_URL: `${API}/`,
  SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
});

const VIEW = {
  storefront: {
    public_id: "sf_1",
    business_name: "Maison Awa",
    name: "Maison Awa",
    locality: { id: "l", name: "Ouagadougou" },
    zone: { id: "z", name: "Gounghin" },
    address: "Avenue Kwamé N’Krumah",
    hours: [],
    photos: [],
    category_ids: [],
    standing: "verified",
  },
  other_branches: [],
  server_time: "2026-12-02T10:00:00Z",
};

interface Call {
  readonly url: string;
  readonly init: RequestInit | undefined;
}

function fake(answer: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: typeof url === "string" ? url : url instanceof URL ? url.href : url.url, init });
    return answer();
  }) as typeof globalThis.fetch;
  return { calls, fetch };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("readStorefront", () => {
  it("asks getPublicStorefront with nothing but Accept, and reads the storefront", async () => {
    const { calls, fetch } = fake(() => json(200, VIEW));
    const read = await readStorefront("sf_1", { env: ENV, fetch });
    expect(read).toMatchObject({ kind: "ok", value: { name: "Maison Awa", standing: "verified" } });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`${API}/v1/storefronts/sf_1`);
    const init = calls[0]?.init;
    expect(init).toMatchObject({ method: "GET", cache: "no-store", credentials: "omit", redirect: "error" });
    expect(init?.headers).toEqual({ accept: "application/json" });
    expect(init?.body).toBeUndefined();
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("reads NOT_FOUND, and INVALID_REQUEST naming the public_id, alike, as missing", async () => {
    for (const body of [
      { code: "NOT_FOUND", message: "x", request_id: "r" },
      { code: "INVALID_REQUEST", message: "x", request_id: "r", param: "public_id" },
    ] as const) {
      const { fetch } = fake(() => json(statusOf(body.code), body));
      expect(await readStorefront("sf_1", { env: ENV, fetch }), body.code).toEqual({ kind: "missing" });
      expect(await readReviews("sf_1", { env: ENV, fetch }), body.code).toEqual({ kind: "missing" });
    }
  });

  it("reads a 404 or 422 without that word as unavailable, so an outage never reads as missing", async () => {
    const answers = [
      json(404, {}),
      json(404, { message: "Not a route" }),
      new Response("Not Found", { status: 404 }),
      json(404, { code: "INVALID_REQUEST", param: "public_id" }),
      json(422, { code: "INVALID_REQUEST", param: "accept" }),
      json(422, { code: "INVALID_REQUEST" }),
      json(422, { code: "NOT_FOUND" }),
      json(400, { code: "INVALID_REQUEST", param: "public_id" }),
      json(410, { code: "NOT_FOUND" }),
    ];
    for (const answer of answers) {
      const { fetch } = fake(() => answer);
      expect(await readStorefront("sf_1", { env: ENV, fetch }), String(answer.status)).toEqual({ kind: "unavailable" });
    }
  });

  it("lets go of a body it doesn't read", async () => {
    let cancelled = false;
    const body = new ReadableStream({
      cancel() {
        cancelled = true;
      },
    });
    const { fetch } = fake(() => new Response(body, { status: 503 }));
    expect(await readStorefront("sf_1", { env: ENV, fetch })).toEqual({ kind: "unavailable" });
    expect(cancelled).toBe(true);
  });

  it("sends no id outside the contract's pattern", async () => {
    const { calls, fetch } = fake(() => json(200, VIEW));
    for (const id of ["", "a/b", "../health", "sf 1", "é", "a".repeat(65)]) {
      expect(await readStorefront(id, { env: ENV, fetch }), id).toEqual({ kind: "missing" });
      expect(await readReviews(id, { env: ENV, fetch }), id).toEqual({ kind: "missing" });
    }
    expect(calls).toEqual([]);
  });

  it("reads any other answer, a broken one or none as unavailable", async () => {
    const answers: (() => Response | Promise<Response>)[] = [
      () => json(500, { code: "INTERNAL", message: "x", request_id: "r" }),
      () => json(503, {}),
      () => json(401, {}),
      () => json(201, VIEW),
      () => new Response("<html>", { status: 200 }),
      () => json(200, { storefront: { name: "Maison Awa" } }),
      () => Promise.reject(new TypeError("fetch failed")),
    ];
    for (const answer of answers) {
      const { fetch } = fake(answer);
      expect(await readStorefront("sf_1", { env: ENV, fetch })).toEqual({ kind: "unavailable" });
    }
  });

  it("stops waiting after its limit", async () => {
    const fetch = ((_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("timed out", "TimeoutError"));
        });
      })) as typeof globalThis.fetch;
    expect(await readStorefront("sf_1", { env: ENV, fetch, timeoutMs: 20 })).toEqual({ kind: "unavailable" });
  });

  it("is unavailable in production without the API's address, without a call", async () => {
    const { calls, fetch } = fake(() => json(200, VIEW));
    expect(await readStorefront("sf_1", { env: env({ NODE_ENV: "production" }), fetch })).toEqual({
      kind: "unavailable",
    });
    expect(calls).toEqual([]);
  });
});

describe("recordVisit", () => {
  it("says a page was opened and nothing else, once, whatever comes of it", async () => {
    const { calls, fetch } = fake(() => new Response(null, { status: 204 }));
    await recordVisit("sf_1", { env: ENV, fetch });
    expect(calls.map(({ url }) => url)).toEqual([`${API}/v1/storefronts/sf_1/visits`]);
    const init = calls[0]?.init;
    expect(init).toMatchObject({ method: "POST", body: '{"opened":"page"}', credentials: "omit", redirect: "error" });
    expect(init?.headers).toEqual({ accept: "application/json", "content-type": "application/json" });
    for (const status of [404, 429, 503]) {
      const refused = fake(() => json(status, { code: "NOT_FOUND" }));
      await expect(recordVisit("sf_1", { env: ENV, fetch: refused.fetch })).resolves.toBeUndefined();
      expect(refused.calls).toHaveLength(1);
    }
    const down = fake(() => Promise.reject(new TypeError("fetch failed")));
    await expect(recordVisit("sf_1", { env: ENV, fetch: down.fetch })).resolves.toBeUndefined();
  });

  it("asks nothing for an id outside the contract's pattern", async () => {
    const { calls, fetch } = fake(() => new Response(null, { status: 204 }));
    await recordVisit("a/b", { env: ENV, fetch });
    expect(calls).toEqual([]);
  });
});

describe("readRecording", () => {
  const link = (url: unknown) => json(200, { url, url_expires_at: "2026-12-02T10:10:00Z", seconds: 14 });
  const SOUND = "https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/sign/monbro-private/voice/1?token=x";

  it("asks getShopRecording with nothing but Accept, and gives the address it signed", async () => {
    const { calls, fetch } = fake(() => link(SOUND));
    expect(await readRecording("sdt_1", { env: ENV, fetch })).toEqual({ kind: "ok", value: SOUND });
    expect(calls.map(({ url }) => url)).toEqual([`${API}/v1/product-details/sdt_1/recording`]);
    expect(calls[0]?.init?.headers).toEqual({ accept: "application/json" });
  });

  it("sends a visitor nowhere but Storage, and says what is gone from what doesn't answer", async () => {
    for (const url of [
      "https://elsewhere.example/voice",
      "http://abcdefghijklmnopqrst.supabase.co/x",
      "/voice",
      null,
    ]) {
      const { fetch } = fake(() => link(url));
      expect(await readRecording("sdt_1", { env: ENV, fetch }), String(url)).toEqual({ kind: "unavailable" });
    }
    const gone = fake(() => json(404, { code: "NOT_FOUND", message: "x", request_id: "r" }));
    expect(await readRecording("sdt_1", { env: ENV, fetch: gone.fetch })).toEqual({ kind: "missing" });
    const never = fake(() => link(SOUND));
    expect(await readRecording("../x", { env: ENV, fetch: never.fetch })).toEqual({ kind: "missing" });
    expect(never.calls).toEqual([]);
  });
});

describe("readReviews", () => {
  it("asks listStorefrontReviews' first page and reads it", async () => {
    const { calls, fetch } = fake(() => json(200, { summary: { reviews: 0 }, items: [] }));
    expect(await readReviews("sf_1", { env: ENV, fetch })).toEqual({
      kind: "ok",
      value: { count: 0, averages: null, items: [], more: false },
    });
    expect(calls.map((call) => call.url)).toEqual([`${API}/v1/storefronts/sf_1/reviews`]);
    expect(calls[0]?.init?.headers).toEqual({ accept: "application/json" });
  });

  it("reads a broken page as unavailable", async () => {
    const { fetch } = fake(() => json(200, { items: [] }));
    expect(await readReviews("sf_1", { env: ENV, fetch })).toEqual({ kind: "unavailable" });
  });
});

describe("readBuyingPlan and readOffers", () => {
  const PATH = "/v1/buying-plans/{buying_plan_id}";
  const PLAN = openapi.paths[PATH].get.responses["200"].content["application/json"].examples.open.value;
  const PAGE = openapi.paths[`${PATH}/proposals`].get.responses["200"].content["application/json"].examples.three.value;

  it("ask for the plan and its first hundred offers with nothing but Accept", async () => {
    const plan = fake(() => json(200, PLAN));
    expect(await readBuyingPlan("pa_1", { env: ENV, fetch: plan.fetch })).toMatchObject({
      kind: "ok",
      value: { title: "Smart TV 43 pouces", interested: 46 },
    });
    const offers = fake(() => json(200, PAGE));
    expect(await readOffers("pa_1", { env: ENV, fetch: offers.fetch })).toMatchObject({
      kind: "ok",
      value: { total: 3, more: false },
    });
    expect([...plan.calls, ...offers.calls].map(({ url }) => url)).toEqual([
      `${API}/v1/buying-plans/pa_1`,
      `${API}/v1/buying-plans/pa_1/proposals?limit=100`,
    ]);
    for (const { init } of [...plan.calls, ...offers.calls]) {
      expect(init).toMatchObject({ method: "GET", cache: "no-store", credentials: "omit", redirect: "error" });
      expect(init?.headers).toEqual({ accept: "application/json" });
      expect(init?.body).toBeUndefined();
    }
  });

  it("wait less for the offers than for the plan, which stands without them", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const { fetch } = fake(() => json(200, PAGE));
    await readBuyingPlan("pa_1", { env: ENV, fetch });
    await readOffers("pa_1", { env: ENV, fetch });
    expect(timeout.mock.calls).toEqual([[10_000], [4_000]]);
    timeout.mockRestore();
  });

  it("read the two codes of a missing plan, and nothing else, as missing (T7)", async () => {
    for (const read of [readBuyingPlan, readOffers]) {
      for (const [body, kind] of [
        [{ code: "NOT_FOUND", message: "x", request_id: "r" }, "missing"],
        [{ code: "INVALID_REQUEST", message: "x", request_id: "r", param: "buying_plan_id" }, "missing"],
        [{ code: "INVALID_REQUEST", message: "x", request_id: "r", param: "limit" }, "unavailable"],
      ] as const) {
        const { fetch } = fake(() => json(statusOf(body.code), body));
        expect((await read("pa_1", { env: ENV, fetch })).kind, JSON.stringify(body)).toBe(kind);
      }
      const { calls, fetch } = fake(() => json(200, {}));
      expect((await read("a/b", { env: ENV, fetch })).kind).toBe("missing");
      expect(calls).toEqual([]);
      expect((await read("pa_1", { env: ENV, fetch })).kind).toBe("unavailable");
    }
  });
});

describe("the settings", () => {
  it("take the API's address without its trailing slash, or the mock outside production", () => {
    expect(apiUrl(env({ NODE_ENV: "production", MONBRO_API_URL: "https://api.example//" }))).toBe(
      "https://api.example",
    );
    expect(apiUrl(env({ NODE_ENV: "development" }))).toBe(MOCK_API_URL);
    expect(apiUrl(env({ NODE_ENV: "test" }))).toBe(MOCK_API_URL);
    expect(apiUrl(env({ NODE_ENV: "production" }))).toBeNull();
  });

  it("allow photos from the project's Storage objects alone, over HTTPS", () => {
    expect(storagePrefix(env({ SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co" }))).toBe(
      "https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/",
    );
    expect(storagePrefix(env({ SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co/" }))).toBe(
      "https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/",
    );
    for (const value of [
      undefined,
      "",
      "abcdefghijklmnopqrst.supabase.co",
      "http://abcdefghijklmnopqrst.supabase.co",
      "https://abcdefghijklmnopqrst.supabase.co/storage",
      "https://abcdefghijklmnopqrst.supabase.co?x=1",
      "https://user:pass@abcdefghijklmnopqrst.supabase.co",
      "https://abcdefghijklmnopqrst.supabase.co;img-src *",
    ]) {
      expect(storagePrefix(env({ SUPABASE_URL: value })), String(value)).toBeNull();
    }
  });

  it("put that prefix in img-src and media-src and nothing else", () => {
    const prefix = storagePrefix(ENV);
    const loads = (csp: string) => csp.split("; ").filter((part) => /^(?:img|media)-src/u.test(part));
    expect(loads(contentSecurityPolicy("n", false, prefix))).toEqual([
      "img-src 'self' https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/",
      "media-src 'self' https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/",
    ]);
    expect(loads(contentSecurityPolicy("n", false, null))).toEqual(["img-src 'self'", "media-src 'self'"]);
    expect(contentSecurityPolicy("n", false, prefix)).not.toContain("https:;");
    expect(contentSecurityPolicy("n", false, prefix)).toContain("default-src 'self'; script-src");
  });
});
