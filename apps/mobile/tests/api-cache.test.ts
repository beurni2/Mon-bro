// The persisted cache (src/api/cache.ts; docs/TECH-DESIGN.md section 4; T13, T52): only the query
// kinds on PERSISTED reach the phone's storage, never an upload's signed URL or a failed answer;
// sign-out, sign-in and a revoked session empty memory and disk; a branch or merchant that
// `GET /v1/me/pro` no longer lists loses its data at once; a restored cache gives each answer with
// the server's time of its last refresh; an older cache's shape is dropped.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { dehydrate, type QueryClient } from "@tanstack/react-query";
import { persistQueryClientRestore, persistQueryClientSave } from "@tanstack/react-query-persist-client";

import { BUSTER, CACHE_KEY, createQueryClient, emptyCache, persistOptions, purgeLostAccess } from "../src/api/cache.ts";
import { keys, PERSISTED } from "../src/api/keys.ts";

const at = "2026-12-02T08:40:00.000Z";
const fetched = <T>(data: T) => ({ data, at });

// Each client's queries hold a seven-day collection timer (gcTime); clearing the clients after each
// test stops them, so Jest's worker exits on its own.
const clients: QueryClient[] = [];
function newClient() {
  const client = createQueryClient();
  clients.push(client);
  return client;
}
afterEach(() => {
  for (const client of clients.splice(0)) client.clear();
});

function seeded() {
  const client = newClient();
  client.setQueryData(keys.me(), fetched({ id: "me-1", display_name: "Ben" }));
  client.setQueryData(keys.pro(), fetched({ merchants: [], branches: [], invitations: [] }));
  client.setQueryData(keys.branch("b-1", "stock"), fetched({ items: [] }));
  client.setQueryData(keys.upload("u-1"), fetched({ upload_url: "https://storage.test/signed-sentinel-41f0" }));
  client.setQueryData(["search", "riz"], fetched({ items: [] }));
  return client;
}

const save = (client: QueryClient) =>
  persistQueryClientSave({
    queryClient: client,
    persister: persistOptions.persister,
    buster: BUSTER,
    dehydrateOptions: persistOptions.dehydrateOptions,
  });

beforeEach(async () => {
  await AsyncStorage.clear();
});

test("PERSISTED names the account's own lists, and never an upload, a document, a code or a token", () => {
  expect([...PERSISTED].sort()).toEqual(["branch", "categories", "localities", "me", "merchant", "pro", "zones"]);
  for (const never of ["upload", "document", "code", "token", "session", "search"])
    expect(PERSISTED.has(never)).toBe(false);
});

test("only PERSISTED kinds are dehydrated: never an upload's signed URL, a search, or a failed query", async () => {
  const client = seeded();
  await client
    .query({ queryKey: keys.merchant("m-1"), queryFn: () => Promise.reject(new Error("offline")), retry: false })
    .catch(() => undefined);
  const state = dehydrate(client, persistOptions.dehydrateOptions);
  expect(state.queries.map((query) => query.queryKey[0]).sort()).toEqual(["branch", "me", "pro"]);
  expect(JSON.stringify(state)).not.toContain("signed-sentinel-41f0");
});

test("what reaches AsyncStorage holds the account's lists and nothing else", async () => {
  await save(seeded());
  const stored = (await AsyncStorage.getItem(CACHE_KEY)) ?? "";
  expect(stored).toContain('"display_name":"Ben"');
  expect(stored).not.toContain("signed-sentinel-41f0");
  expect(stored).not.toContain('"riz"');
});

test("emptying the cache clears memory and the phone's storage", async () => {
  const client = seeded();
  await save(client);
  await emptyCache(client);
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});

test("a branch or merchant no longer listed by GET /v1/me/pro loses its data at once; the others keep theirs", () => {
  const client = newClient();
  client.setQueryData(keys.branch("b-1", "stock"), fetched({}));
  client.setQueryData(keys.branch("b-2", "stock"), fetched({}));
  client.setQueryData(keys.branch("b-2", "movements"), fetched({}));
  client.setQueryData(keys.merchant("m-1"), fetched({}));
  client.setQueryData(keys.merchant("m-2", "staff"), fetched({}));
  client.setQueryData(keys.me(), fetched({}));
  purgeLostAccess(client, {
    merchants: [{ id: "m-1" }],
    branches: [{ branch: { id: "b-1" } }],
  });
  expect(
    client
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey)
      .sort(),
  ).toEqual([keys.branch("b-1", "stock"), keys.me(), keys.merchant("m-1")].sort());
});

test("a restored cache gives each answer with the server's time of its last refresh (the offline read)", async () => {
  await save(seeded());
  const restored = newClient();
  await persistQueryClientRestore({
    queryClient: restored,
    persister: persistOptions.persister,
    buster: BUSTER,
    maxAge: persistOptions.maxAge,
  });
  expect(restored.getQueryData(keys.me())).toEqual({ data: { id: "me-1", display_name: "Ben" }, at });
  expect(restored.getQueryData(keys.upload("u-1"))).toBeUndefined();
});

test("a cache saved in an older shape is dropped and deleted", async () => {
  const client = seeded();
  await persistQueryClientSave({
    queryClient: client,
    persister: persistOptions.persister,
    buster: "0",
    dehydrateOptions: persistOptions.dehydrateOptions,
  });
  const restored = newClient();
  await persistQueryClientRestore({
    queryClient: restored,
    persister: persistOptions.persister,
    buster: BUSTER,
    maxAge: persistOptions.maxAge,
  });
  expect(restored.getQueryData(keys.me())).toBeUndefined();
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});

test("a cache older than its life is dropped and deleted", async () => {
  await persistOptions.persister.persistClient({
    timestamp: Date.now() - persistOptions.maxAge - 1,
    buster: BUSTER,
    clientState: dehydrate(seeded(), persistOptions.dehydrateOptions),
  });
  const restored = newClient();
  await persistQueryClientRestore({
    queryClient: restored,
    persister: persistOptions.persister,
    buster: BUSTER,
    maxAge: persistOptions.maxAge,
  });
  expect(restored.getQueryData(keys.me())).toBeUndefined();
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});
