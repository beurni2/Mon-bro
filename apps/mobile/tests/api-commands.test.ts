// Writes (src/api/commands.ts; T54; docs/TECH-DESIGN.md section 4; T52): a command keeps its
// idempotency key across every retry of the same action and a new action gets a new key; a
// versioned write sends If-Match with the version read; a command is never queued offline: it fails
// at once as offline instead of pausing to replay later, and no mutation is ever persisted.
import { dehydrate, MutationObserver, onlineManager, type QueryClient } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react-native";

import { createQueryClient, persistOptions } from "../src/api/cache.ts";
import { commandHeaders, keepsKey, newCommand, useCommand } from "../src/api/commands.ts";
import { send } from "../src/api/http.ts";
import { FailureError, fetched } from "../src/api/query.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let mockNext = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockNext += 1;
    return `00000000-0000-4000-8000-${String(mockNext).padStart(12, "0")}`;
  },
}));

// A client's mutations hold a collection timer; clearing the clients after each test stops it.
const clients: QueryClient[] = [];
function newClient() {
  const client = createQueryClient();
  clients.push(client);
  return client;
}
afterEach(() => {
  onlineManager.setOnline(true);
  for (const client of clients.splice(0)) client.clear();
});

test("a command keeps its key on every try until the server answers it; the next action gets a new one", async () => {
  const keys: string[] = [];
  const answers: (() => Promise<Response>)[] = [
    () => Promise.reject(new TypeError("Network request failed")),
    () => Promise.resolve(new Response("<html>502</html>", { status: 502 })),
    () => Promise.resolve(json(429, { code: "RATE_LIMITED", message: "…", request_id: "r", retry_after_seconds: 30 })),
    () => Promise.resolve(json(201, { id: "m-1" })),
    () => Promise.resolve(json(409, { code: "VERSION_CONFLICT", message: "…", request_id: "r", current_version: 4 })),
    () => Promise.resolve(json(201, { id: "m-2" })),
  ];
  const fetcher = (_url: string, init: RequestInit) => {
    keys.push((init.headers as Record<string, string>)["Idempotency-Key"] ?? "");
    return (answers.shift() ?? (() => Promise.reject(new Error("no more answers"))))();
  };
  const hook = await renderHook(() => useCommand());
  const attempt = async () => {
    const command = hook.result.current;
    try {
      await fetched(
        (request) => send(request, fetcher, "https://api.test"),
        { method: "POST", path: "/v1/merchants", body: {}, headers: commandHeaders(command.key()) },
        (value): value is unknown => value !== undefined,
      );
      command.settle();
    } catch (error) {
      command.settle(error);
    }
  };
  for (let i = 0; i < 6; i += 1) await attempt();
  // offline, unavailable and too many tries keep the key; the receipt ends the action; a refusal on
  // its merits too.
  expect(keys[0]).toBe(keys[1]);
  expect(keys[1]).toBe(keys[2]);
  expect(keys[2]).toBe(keys[3]);
  expect(keys[4]).not.toBe(keys[3]);
  expect(keys[5]).not.toBe(keys[4]);
  expect(new Set(keys).size).toBe(3);
});

test("keepsKey: no answer, too many tries and an ended session keep the key; any answer on its merits ends it", () => {
  const kept = [
    { kind: "offline" },
    { kind: "unavailable" },
    { kind: "rateLimited", waitSeconds: 30 },
    { kind: "signedOut" },
  ] as const;
  for (const failure of kept) expect(keepsKey(new FailureError(failure))).toBe(true);
  const ended = [
    { kind: "versionConflict", currentVersion: 4 },
    { kind: "stateConflict" },
    { kind: "invalid", param: "brand" },
    { kind: "missing", param: null },
    { kind: "forbidden" },
    { kind: "idempotencyMismatch" },
  ] as const;
  for (const failure of ended) expect(keepsKey(new FailureError(failure))).toBe(false);
  expect(keepsKey(new Error("not the API's"))).toBe(false);
});

test("a versioned write sends If-Match with the version read, in quotes, of one to ten digits", () => {
  const command = newCommand();
  expect(commandHeaders(command.key, 3)).toEqual({ "Idempotency-Key": command.key, "If-Match": '"3"' });
  expect(commandHeaders(null, 12)).toEqual({ "If-Match": '"12"' });
  expect(commandHeaders(null, 9_999_999_999)).toEqual({ "If-Match": '"9999999999"' });
  for (const wrong of [0, -1, 1.5, 10_000_000_000]) expect(() => commandHeaders(null, wrong)).toThrow();
});

test("offline, a command fails at once as offline: it isn't paused to replay later", async () => {
  onlineManager.setOnline(false);
  const client = newClient();
  const observer = new MutationObserver(client, {
    mutationFn: () => Promise.reject(new FailureError({ kind: "offline" })),
  });
  await expect(observer.mutate()).rejects.toBeInstanceOf(FailureError);
  const [mutation] = client.getMutationCache().getAll();
  expect(mutation?.state.status).toBe("error");
  expect(mutation?.state.isPaused).toBe(false);
});

test("no mutation is ever persisted, finished or not", async () => {
  const client = newClient();
  const observer = new MutationObserver(client, { mutationFn: () => new Promise(() => undefined) });
  void observer.mutate();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(client.getMutationCache().getAll()).toHaveLength(1);
  expect(dehydrate(client, persistOptions.dehydrateOptions).mutations).toEqual([]);
});
