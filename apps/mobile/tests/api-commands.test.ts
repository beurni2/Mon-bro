// Writes (src/api/commands.ts; T54; docs/TECH-DESIGN.md section 4; T52): a command keeps its
// idempotency key across every retry of the same action and a new action gets a new key; a
// versioned write sends If-Match with the version read; a command is never queued offline: it fails
// at once as offline instead of pausing to replay later, and no mutation is ever persisted.
import { dehydrate, MutationObserver, onlineManager, type QueryClient } from "@tanstack/react-query";

import { createQueryClient, persistOptions } from "../src/api/cache.ts";
import { commandHeaders, newCommand } from "../src/api/commands.ts";
import { FailureError } from "../src/api/query.ts";
import { send } from "../src/api/http.ts";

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

test("each action gets its own key, and a retry of the same action keeps it", async () => {
  const first = newCommand();
  const second = newCommand();
  expect(first.key).not.toBe(second.key);
  const keys: string[] = [];
  let attempt = 0;
  const fetcher = (_url: string, init: RequestInit) => {
    keys.push((init.headers as Record<string, string>)["Idempotency-Key"] ?? "");
    attempt += 1;
    return attempt === 1
      ? Promise.reject(new TypeError("Network request failed"))
      : Promise.resolve(new Response("{}", { status: 201, headers: { "content-type": "application/json" } }));
  };
  const request = { method: "POST" as const, path: "/v1/merchants", body: {}, headers: commandHeaders(first) };
  expect((await send(request, fetcher, "https://api.test")).kind).toBe("offline");
  expect((await send(request, fetcher, "https://api.test")).kind).toBe("ok");
  expect(keys).toEqual([first.key, first.key]);
});

test("a versioned write sends If-Match with the version read, in quotes", () => {
  const command = newCommand();
  expect(commandHeaders(command, 3)).toEqual({ "Idempotency-Key": command.key, "If-Match": '"3"' });
  expect(commandHeaders(null, 12)).toEqual({ "If-Match": '"12"' });
  expect(() => commandHeaders(null, 0)).toThrow();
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
