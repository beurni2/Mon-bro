// The bearer token (src/api/session.ts; ADR-008): every request that finds the access token
// expired waits on one refresh, whose new tokens are saved before any request uses them; a refresh
// the server refuses means the session was revoked (recovery included, T21), and the phone signs
// out once; a refresh that can't reach the server changes nothing.
import { authorized, type TokenStore } from "../src/api/session.ts";

const BASE = "https://api.test";

type Tokens = { access_token: string; refresh_token: string };

function store(initial: Tokens | null) {
  let tokens = initial;
  const saved: unknown[] = [];
  let ended = 0;
  const value: TokenStore = {
    read: () => Promise.resolve(tokens),
    save: (session) => {
      saved.push(session);
      tokens = { access_token: session.access_token, refresh_token: session.refresh_token };
      return Promise.resolve();
    },
    installation: () => Promise.resolve("00000000-0000-4000-8000-0000000000aa"),
    ended: () => {
      ended += 1;
      return Promise.resolve();
    },
  };
  return { value, saved, endedCount: () => ended, current: () => tokens };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const unauthenticated = () => json(401, { code: "UNAUTHENTICATED", message: "…", request_id: "r" });

const renewed = {
  access_token: "access-2",
  access_expires_at: "2026-12-02T09:00:00.000Z",
  refresh_token: "refresh-2",
  refresh_expires_at: "2027-01-01T08:00:00.000Z",
  server_time: "2026-12-02T08:45:00.000Z",
};

type Call = { url: string; auth: string | null; body: string | null };

function server(onRefresh: () => Promise<Response> | Response) {
  const calls: Call[] = [];
  const fetcher = (url: string, init: RequestInit) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    calls.push({ url, auth: headers.authorization ?? null, body: typeof init.body === "string" ? init.body : null });
    if (url.endsWith("/v1/auth/refresh")) return Promise.resolve(onRefresh());
    if (headers.authorization === "Bearer access-2") return Promise.resolve(json(200, { id: url }));
    return Promise.resolve(unauthenticated());
  };
  return { calls, fetcher };
}

test("three requests that find the token expired share one refresh, saved before they're sent again", async () => {
  const tokens = store({ access_token: "access-1", refresh_token: "refresh-1" });
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { calls, fetcher } = server(async () => {
    await gate;
    return json(200, renewed);
  });
  const send = authorized(tokens.value, fetcher, BASE);
  const answers = Promise.all(["/v1/me", "/v1/me/pro", "/v1/localities"].map((path) => send({ method: "GET", path })));
  await new Promise((resolve) => setTimeout(resolve, 0));
  release();
  const results = await answers;
  expect(results.map((answer) => answer.kind)).toEqual(["ok", "ok", "ok"]);
  const refreshes = calls.filter((call) => call.url.endsWith("/v1/auth/refresh"));
  expect(refreshes).toHaveLength(1);
  expect(JSON.parse(refreshes[0]?.body ?? "{}")).toEqual({
    refresh_token: "refresh-1",
    installation_id: "00000000-0000-4000-8000-0000000000aa",
  });
  expect(tokens.saved).toEqual([renewed]);
  const retried = calls.filter((call) => call.auth === "Bearer access-2").map((call) => call.url);
  expect(retried.sort()).toEqual(
    ["https://api.test/v1/localities", "https://api.test/v1/me", "https://api.test/v1/me/pro"].sort(),
  );
  expect(tokens.endedCount()).toBe(0);
});

test("after a refresh, later requests use the new token without refreshing again", async () => {
  const tokens = store({ access_token: "access-1", refresh_token: "refresh-1" });
  const { calls, fetcher } = server(() => json(200, renewed));
  const send = authorized(tokens.value, fetcher, BASE);
  expect((await send({ method: "GET", path: "/v1/me" })).kind).toBe("ok");
  expect((await send({ method: "GET", path: "/v1/me/pro" })).kind).toBe("ok");
  expect(calls.filter((call) => call.url.endsWith("/v1/auth/refresh"))).toHaveLength(1);
});

test("a refresh refused with 401 signs the phone out once, and every waiting request is signed out", async () => {
  const tokens = store({ access_token: "access-1", refresh_token: "refresh-1" });
  const { fetcher } = server(() => unauthenticated());
  const send = authorized(tokens.value, fetcher, BASE);
  const results = await Promise.all([
    send({ method: "GET", path: "/v1/me" }),
    send({ method: "GET", path: "/v1/me/pro" }),
  ]);
  expect(results.map((answer) => (answer.kind === "refused" ? answer.status : answer.kind))).toEqual([401, 401]);
  expect(tokens.endedCount()).toBe(1);
  expect(tokens.saved).toEqual([]);
});

test("a refresh that can't reach the server keeps the tokens and answers offline", async () => {
  const tokens = store({ access_token: "access-1", refresh_token: "refresh-1" });
  const { fetcher } = server(() => Promise.reject(new TypeError("Network request failed")));
  const send = authorized(tokens.value, fetcher, BASE);
  expect(await send({ method: "GET", path: "/v1/me" })).toEqual({ kind: "offline" });
  expect(tokens.current()).toEqual({ access_token: "access-1", refresh_token: "refresh-1" });
  expect(tokens.endedCount()).toBe(0);
});

test("a refresh answer that isn't a session changes nothing and reads as unavailable", async () => {
  const tokens = store({ access_token: "access-1", refresh_token: "refresh-1" });
  const { fetcher } = server(() => new Response("<html>502</html>", { status: 502 }));
  const send = authorized(tokens.value, fetcher, BASE);
  const answer = await send({ method: "GET", path: "/v1/me" });
  expect(answer.kind === "refused" && answer.status).toBe(502);
  expect(tokens.current()).toEqual({ access_token: "access-1", refresh_token: "refresh-1" });
  expect(tokens.endedCount()).toBe(0);
});

test("with no session stored, a request goes without a token, and a 401 doesn't try to refresh", async () => {
  const tokens = store(null);
  const { calls, fetcher } = server(() => json(200, renewed));
  const send = authorized(tokens.value, fetcher, BASE);
  const answer = await send({ method: "GET", path: "/v1/localities" });
  expect(answer.kind === "refused" && answer.status).toBe(401);
  expect(calls).toHaveLength(1);
  expect(calls[0]?.auth).toBeNull();
});
