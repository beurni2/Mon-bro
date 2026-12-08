// The bearer token (src/api/session.ts; ADR-008): every request that finds the access token
// expired waits on one refresh, whose new tokens are saved before any request uses them; a refresh
// the server refuses with UNAUTHENTICATED means the session was revoked (recovery included, T21),
// and the phone signs out once; a refresh that can't reach the server is tried once more, then
// changes nothing. Every request stays with the session it started under: a sign-out or another
// account's sign-in during a refresh is never undone or written over, and no request of one session
// is sent with another's token.
import { authorized, type Held, type TokenStore } from "../src/api/session.ts";

const BASE = "https://api.test";

type Tokens = { access_token: string; refresh_token: string };

/** A token store as src/session/storage.ts keeps it: a generation per sign-in and sign-out, and a
 * refresh's tokens saved, or the session ended, only in the session they came from. */
function store(initial: Tokens | null) {
  let tokens = initial;
  let generation = 1;
  const saved: unknown[] = [];
  let ended = 0;
  let readFails = false;
  let saveFails = false;
  const same = (held: Held) => held.generation === generation && tokens?.refresh_token === held.tokens.refresh_token;
  const value: TokenStore = {
    read: () =>
      readFails ? Promise.reject(new Error("keystore")) : Promise.resolve(tokens ? { tokens, generation } : null),
    save: (held, session) => {
      if (saveFails) return Promise.reject(new Error("keystore"));
      if (!same(held)) return Promise.resolve(false);
      saved.push(session);
      tokens = { access_token: session.access_token, refresh_token: session.refresh_token };
      return Promise.resolve(true);
    },
    installation: () => Promise.resolve("00000000-0000-4000-8000-0000000000aa"),
    ended: (held) => {
      if (same(held)) {
        ended += 1;
        tokens = null;
        generation += 1;
      }
      return Promise.resolve();
    },
  };
  return {
    value,
    saved,
    endedCount: () => ended,
    current: () => tokens,
    signOut: () => {
      tokens = null;
      generation += 1;
    },
    signIn: (next: Tokens) => {
      tokens = next;
      generation += 1;
    },
    failReads: () => {
      readFails = true;
    },
    failSaves: () => {
      saveFails = true;
    },
  };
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

function server(onRefresh: () => Promise<Response> | Response, good = ["Bearer access-2"]) {
  const calls: Call[] = [];
  const fetcher = (url: string, init: RequestInit) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    calls.push({ url, auth: headers.authorization ?? null, body: typeof init.body === "string" ? init.body : null });
    if (url.endsWith("/v1/auth/refresh")) return Promise.resolve(onRefresh());
    if (good.includes(headers.authorization ?? "")) return Promise.resolve(json(200, { id: url }));
    return Promise.resolve(unauthenticated());
  };
  const refreshes = () => calls.filter((call) => call.url.endsWith("/v1/auth/refresh"));
  return { calls, fetcher, refreshes };
}

/** A refresh that waits until the test lets it answer. */
function gated(answer: () => Response) {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    onRefresh: async () => {
      await gate;
      return answer();
    },
    release: () => {
      release();
    },
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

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

test("a refresh refused with UNAUTHENTICATED signs the phone out once, and every waiting request is signed out", async () => {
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

test("a refresh that can't reach the server is tried once more at once, then keeps the tokens and answers offline", async () => {
  const tokens = store({ access_token: "access-1", refresh_token: "refresh-1" });
  const { fetcher, refreshes } = server(() => Promise.reject(new TypeError("Network request failed")));
  const send = authorized(tokens.value, fetcher, BASE);
  expect(await send({ method: "GET", path: "/v1/me" })).toEqual({ kind: "offline" });
  expect(refreshes()).toHaveLength(2);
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

test("a refresh whose first try is lost is tried again at once, with the same refresh token, and renews", async () => {
  const tokens = store({ access_token: "access-1", refresh_token: "refresh-1" });
  let tries = 0;
  const { fetcher, refreshes } = server(() => {
    tries += 1;
    return tries === 1 ? Promise.reject(new TypeError("Network request failed")) : json(200, renewed);
  });
  const send = authorized(tokens.value, fetcher, BASE);
  expect((await send({ method: "GET", path: "/v1/me" })).kind).toBe("ok");
  expect(refreshes().map((call) => JSON.parse(call.body ?? "{}") as { refresh_token: string })).toEqual([
    expect.objectContaining({ refresh_token: "refresh-1" }),
    expect.objectContaining({ refresh_token: "refresh-1" }),
  ]);
  expect(tokens.saved).toEqual([renewed]);
});

test("a 401 on the refresh without the contract's body (an intermediary's page) ends nothing", async () => {
  const tokens = store({ access_token: "access-1", refresh_token: "refresh-1" });
  const { fetcher } = server(() => new Response("<html>401</html>", { status: 401 }));
  const send = authorized(tokens.value, fetcher, BASE);
  const answer = await send({ method: "GET", path: "/v1/me" });
  expect(answer).toEqual({ kind: "refused", status: 401, error: null, retryAfter: null });
  expect(tokens.endedCount()).toBe(0);
  expect(tokens.current()).toEqual({ access_token: "access-1", refresh_token: "refresh-1" });
});

test("a sign-out during a refresh stays a sign-out: nothing saved, nothing sent again", async () => {
  const tokens = store({ access_token: "access-1", refresh_token: "refresh-1" });
  const refresh = gated(() => json(200, renewed));
  const { calls, fetcher } = server(refresh.onRefresh);
  const send = authorized(tokens.value, fetcher, BASE);
  const answer = send({ method: "GET", path: "/v1/me" });
  await tick();
  tokens.signOut();
  refresh.release();
  expect(await answer).toEqual(expect.objectContaining({ kind: "refused", status: 401 }));
  expect(tokens.saved).toEqual([]);
  expect(tokens.current()).toBeNull();
  expect(calls.filter((call) => call.auth === "Bearer access-2")).toEqual([]);
});

test("another account signing in during a refresh: its session isn't written over, ended, or used for the first's request", async () => {
  const tokens = store({ access_token: "access-1", refresh_token: "refresh-1" });
  const refresh = gated(() => json(200, renewed));
  const { calls, fetcher } = server(refresh.onRefresh, ["Bearer access-2", "Bearer access-b"]);
  const send = authorized(tokens.value, fetcher, BASE);
  const answer = send({ method: "POST", path: "/v1/me/zones", body: { zone_ids: [] } });
  await tick();
  tokens.signIn({ access_token: "access-b", refresh_token: "refresh-b" });
  refresh.release();
  expect(await answer).toEqual(expect.objectContaining({ kind: "refused", status: 401 }));
  expect(tokens.current()).toEqual({ access_token: "access-b", refresh_token: "refresh-b" });
  expect(tokens.saved).toEqual([]);
  expect(tokens.endedCount()).toBe(0);
  expect(calls.filter((call) => call.auth === "Bearer access-b" || call.auth === "Bearer access-2")).toEqual([]);
});

test("a revoked first session can't sign out the account that signed in after it", async () => {
  const tokens = store({ access_token: "access-1", refresh_token: "refresh-1" });
  const refresh = gated(() => unauthenticated());
  const { fetcher } = server(refresh.onRefresh);
  const send = authorized(tokens.value, fetcher, BASE);
  const answer = send({ method: "GET", path: "/v1/me" });
  await tick();
  tokens.signIn({ access_token: "access-b", refresh_token: "refresh-b" });
  refresh.release();
  await answer;
  expect(tokens.endedCount()).toBe(0);
  expect(tokens.current()).toEqual({ access_token: "access-b", refresh_token: "refresh-b" });
});

test("when secure storage can't be read, a request goes as a guest's", async () => {
  const tokens = store({ access_token: "access-1", refresh_token: "refresh-1" });
  tokens.failReads();
  const { calls, fetcher } = server(() => json(200, renewed));
  const send = authorized(tokens.value, fetcher, BASE);
  const answer = await send({ method: "GET", path: "/v1/localities" });
  expect(answer.kind === "refused" && answer.status).toBe(401);
  expect(calls.map((call) => call.auth)).toEqual([null]);
});

test("when a refresh's tokens can't be saved, the request reads as unavailable and isn't sent again", async () => {
  const tokens = store({ access_token: "access-1", refresh_token: "refresh-1" });
  tokens.failSaves();
  const { calls, fetcher } = server(() => json(200, renewed));
  const send = authorized(tokens.value, fetcher, BASE);
  expect(await send({ method: "GET", path: "/v1/me" })).toEqual({
    kind: "refused",
    status: 200,
    error: null,
    retryAfter: null,
  });
  expect(calls.filter((call) => call.auth === "Bearer access-2")).toEqual([]);
});
