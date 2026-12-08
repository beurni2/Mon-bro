// One request to the API (src/api/http.ts): the path's parameters encoded, the query, JSON in and
// out, the server's time with every answer (T1), and a weak network's failures read as `offline`
// or `unavailable`, never a crash.
import { send, urlOf } from "../src/api/http.ts";

const BASE = "https://api.test";

type Call = { url: string; init: RequestInit };

function fake(answer: () => Promise<Response> | Response) {
  const calls: Call[] = [];
  const fetcher = (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(answer());
  };
  return { calls, fetcher };
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

test("the path's parameters are encoded and the query is added, arrays repeated", () => {
  expect(
    urlOf(BASE, "/v1/branches/{branch_id}/stock", { branch_id: "a/b c" }, { limit: 20, zone_id: ["z1", "z2"] }),
  ).toBe("https://api.test/v1/branches/a%2Fb%20c/stock?limit=20&zone_id=z1&zone_id=z2");
  expect(urlOf(BASE, "/v1/me", {}, { cursor: undefined })).toBe("https://api.test/v1/me");
  expect(() => urlOf(BASE, "/v1/branches/{branch_id}", {}, {})).toThrow("branch_id");
  // A parameter of "." or ".." would make the address name another path once normalised.
  expect(() => urlOf(BASE, "/v1/branches/{branch_id}/stock", { branch_id: ".." }, {})).toThrow("branch_id");
  expect(() => urlOf(BASE, "/v1/branches/{branch_id}/stock", { branch_id: "." }, {})).toThrow("branch_id");
});

test("a JSON answer comes back with the server's time from its body", async () => {
  const { calls, fetcher } = fake(() =>
    json(200, { status: "ok", server_time: "2026-12-02T08:40:00.000Z" }, { date: "Wed, 02 Dec 2026 08:39:59 GMT" }),
  );
  const answer = await send({ method: "GET", path: "/v1/health" }, fetcher, BASE);
  expect(answer).toEqual({
    kind: "ok",
    status: 200,
    body: { status: "ok", server_time: "2026-12-02T08:40:00.000Z" },
    serverTime: "2026-12-02T08:40:00.000Z",
  });
  expect(calls[0]?.init.method).toBe("GET");
  expect(calls[0]?.init.headers).toEqual({ accept: "application/json" });
});

test("without server_time in the body, the server's Date header gives the time", async () => {
  const { fetcher } = fake(() => json(200, { id: "x" }, { date: "Wed, 02 Dec 2026 08:39:59 GMT" }));
  const answer = await send({ method: "GET", path: "/v1/me" }, fetcher, BASE);
  expect(answer.kind === "ok" && answer.serverTime).toBe("2026-12-02T08:39:59.000Z");
});

test("a body is sent as JSON with the headers given", async () => {
  const { calls, fetcher } = fake(() => new Response(null, { status: 204 }));
  const answer = await send(
    { method: "PATCH", path: "/v1/me", body: { display_name: "Ben" }, headers: { "If-Match": '"3"' } },
    fetcher,
    BASE,
  );
  expect(answer).toEqual({ kind: "ok", status: 204, body: null, serverTime: null });
  expect(calls[0]?.init.body).toBe('{"display_name":"Ben"}');
  expect(calls[0]?.init.headers).toEqual({
    "If-Match": '"3"',
    "content-type": "application/json",
    accept: "application/json",
  });
});

test("an error answer keeps the contract's body and the server's wait", async () => {
  const body = { code: "RATE_LIMITED", message: "Trop de tentatives.", request_id: "r1", retry_after_seconds: 30 };
  const { fetcher } = fake(() => json(429, body, { "retry-after": "30" }));
  expect(await send({ method: "GET", path: "/v1/me" }, fetcher, BASE)).toEqual({
    kind: "refused",
    status: 429,
    error: body,
    retryAfter: 30,
  });
});

test("a page that isn't the API's (a captive portal) is a refusal without a body, never a crash", async () => {
  const { fetcher } = fake(() => new Response("<html>Wi-Fi</html>", { status: 200 }));
  expect(await send({ method: "GET", path: "/v1/me" }, fetcher, BASE)).toEqual({
    kind: "refused",
    status: 200,
    error: null,
    retryAfter: null,
  });
});

test("a network failure is offline", async () => {
  const fetcher = () => Promise.reject(new TypeError("Network request failed"));
  expect(await send({ method: "GET", path: "/v1/me" }, fetcher, BASE)).toEqual({ kind: "offline" });
});

test("a request still unanswered after the timeout is offline", async () => {
  jest.useFakeTimers();
  const fetcher = (_url: string, init: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => {
        reject(new Error("aborted"));
      });
    });
  const pending = send({ method: "GET", path: "/v1/me" }, fetcher, BASE);
  jest.advanceTimersByTime(20_000);
  expect(await pending).toEqual({ kind: "offline" });
  jest.useRealTimers();
});

test("without an address to send to, nothing is sent", async () => {
  const { calls, fetcher } = fake(() => json(200, {}));
  expect(await send({ method: "GET", path: "/v1/me" }, fetcher, null)).toEqual({
    kind: "refused",
    status: 0,
    error: null,
    retryAfter: null,
  });
  expect(calls).toHaveLength(0);
});
