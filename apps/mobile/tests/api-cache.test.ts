// The persisted cache (src/api/cache.ts; docs/TECH-DESIGN.md section 4; T7, T13, T52): only the
// whole key shapes on PERSISTED reach the phone's storage, never an upload's signed URL, an Espace Pro
// list no slice has listed yet, or a query with no data; a refetch that fails keeps the last answer
// on the phone; a query answered NOT_FOUND or FORBIDDEN loses its data, with the rest of its branch, unless it's one
// thing of the branch's that wasn't found, which goes alone while the person's own shops are read again;
// a branch or merchant `GET /v1/me/pro` no longer lists loses its data at once; emptying waits for a
// restore in progress; a restored cache gives each answer with the server's time of its last
// refresh; a cache of another shape, another session or past its life is dropped.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { dehydrate, QueryObserver, type QueryClient } from "@tanstack/react-query";
import { persistQueryClientRestore, persistQueryClientSave } from "@tanstack/react-query-persist-client";

import {
  BUSTER,
  busterFor,
  CACHE_KEY,
  createQueryClient,
  emptyCache,
  MAX_AGE,
  persistOptions,
  purgeLostAccess,
  restoreCache,
} from "../src/api/cache.ts";
import { isPersistedKey, keys, PERSISTED } from "../src/api/keys.ts";
import { FailureError } from "../src/api/query.ts";
import { CATALOG_TASKS } from "../src/pro/words.ts";

const at = "2026-12-02T08:40:00.000Z";
const fetched = <T>(data: T) => ({ data, at });
const TAG = "tag-a";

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
  client.setQueryData(keys.branch("b-1", "attachment"), fetched({ url: "https://storage.test/read-sentinel-77b1" }));
  client.setQueryData(keys.upload("u-1"), fetched({ upload_url: "https://storage.test/signed-sentinel-41f0" }));
  client.setQueryData(["search", "riz"], fetched({ items: [] }));
  return client;
}

const save = (client: QueryClient, tag = TAG) =>
  persistQueryClientSave({ ...persistOptions, queryClient: client, buster: busterFor(tag) });

const restored = async (tag = TAG) => {
  const client = newClient();
  await restoreCache(client, tag);
  return client;
};

const failing = (failure: ConstructorParameters<typeof FailureError>[0]) => () =>
  Promise.reject(new FailureError(failure));

beforeEach(async () => {
  await AsyncStorage.clear();
});

test("PERSISTED lists whole key shapes: the account's own lists and the market's, never a whole kind", () => {
  expect(PERSISTED).toEqual([
    ["me"],
    ["pro"],
    ["localities"],
    ["zones", "*"],
    ["categories"],
    ["merchant", "*"],
    ["branch", "*"],
    ["branch", "*", "stock"],
    ["branch", "*", "movements", "*", "*"],
    ["branch", "*", "proposals"],
    ["my-intents"],
    ["my-suggestions"],
    ["branch", "*", "leads"],
    ["branch", "*", "wanteds"],
    ["my-reservations"],
    ["branch", "*", "reservations"],
    ["branch", "*", "dashboard"],
    ["unsettled-payments"],
    ["buying-draft"],
    ["branch", "*", "prices"],
    ["branch", "*", "products"],
    ["daily-packs", "*"],
    ["daily-home", "*"],
    ["daily-prices", "*", "*"],
    ["plans", "*"],
    ["plan", "*"],
    ["my-plans"],
    ["buying-plans", "*"],
    ["my-buying-plans"],
    ["buying-plan", "*"],
    ["buying-seen"],
  ]);
  expect(isPersistedKey(keys.zones("loc-1"))).toBe(true);
  expect(isPersistedKey(keys.merchant("m-1"))).toBe(true);
  expect(isPersistedKey(keys.branch("b-1"))).toBe(true);
  expect(isPersistedKey(keys.branch("b-1", "stock"))).toBe(true);
  // A line's history, by variant and condition (ADR-052).
  expect(isPersistedKey(keys.branch("b-1", "movements", "var-1", "used"))).toBe(true);
  // The merchant's proposals went with Catalogue partagé: a copy kept before isn't saved again.
  expect(isPersistedKey(keys.merchant("m-1", "proposals"))).toBe(false);
  expect(isPersistedKey(keys.branch("b-1", "products"))).toBe(true);
  // Slice 3b: the branch's proposals, for Mes produits' pending cards offline.
  expect(isPersistedKey(keys.branch("b-1", "proposals"))).toBe(true);
  // Slice 5: the branch's leads, kept; one lead (its photos' signed URLs, T14) and the branch's
  // offer stay in memory.
  expect(isPersistedKey(keys.branch("b-1", "leads"))).toBe(true);
  expect(isPersistedKey(keys.branch("b-1", "lead", "int-1"))).toBe(false);
  expect(isPersistedKey(keys.branch("b-1", "offer", "off-1"))).toBe(false);
  // Slice 6a: Offres's list of the branch's private offers stays in memory too.
  expect(isPersistedKey(keys.branch("b-1", "offers"))).toBe(false);
  expect(isPersistedKey(keys.myIntents())).toBe(true);
  // What's new on each request, and what was on the buyer's page: memory only (src/api/news.ts).
  expect(isPersistedKey(keys.requestNews())).toBe(false);
  expect(isPersistedKey(keys.seen("int-1"))).toBe(false);
  // Part 4d: the buyer's suggestions, by their cards' fields (src/api/suggestions.ts `ownSuggestion`);
  // one suggestion, with Studio's messages, stays in memory.
  expect(isPersistedKey(keys.mySuggestions())).toBe(true);
  expect(isPersistedKey(keys.suggestion("csg-1"))).toBe(false);
  // Part 4's F40: an answer to it with no answer back, kept when its screen closes, in memory too.
  expect(isPersistedKey(keys.suggestionAnswer("csg-1"))).toBe(false);
  // Slice 7b: the buyer's reservations, by their cards' fields (src/api/reservations.ts
  // `ownReservation`); one reservation read alone stays in memory.
  expect(isPersistedKey(keys.myReservations())).toBe(true);
  // Slice 7c: the branch's reservations, by their cards' fields (src/api/reservations.ts
  // `shopReservation`), under the branch so they go with its access.
  expect(isPersistedKey(keys.branch("b-1", "reservations"))).toBe(true);
  expect(isPersistedKey(keys.branch("b-1", "reservations", "res-1"))).toBe(false);
  // Part 6's F47: a fiche typed and not saved, kept while the app runs, never on the phone.
  // So do the hours, a conversation's words, a product proposed and an answer to Studio about it.
  for (const typed of [["fiche-typed"], ["hours-typed"], ["thread-draft", "int-1"], ["proposal-typed", "door"]])
    expect(isPersistedKey(keys.branch("b-1", ...typed))).toBe(false);
  expect(isPersistedKey(keys.branch("b-1", "proposal-answer", "cpr-1", "2"))).toBe(false);
  for (const key of [
    keys.branch("b-1", "movements"),
    // A history kept before ADR-052, by variant alone; a line read alone, memory only.
    keys.branch("b-1", "movements", "var-1"),
    keys.branch("b-1", "stock", "var-1", "new"),
    // Slice 7a: the storefront's public preview, memory only (src/api/storefront.ts).
    keys.branch("b-1", "preview"),
    // Slice 9: B31's public page and its reviews, memory only: which shops the buyer opened stays off
    // the phone.
    keys.shop("bq-1"),
    keys.shopReviews("bq-1"),
    // Slice 3a: a catalog v2 search and one variant, memory only (src/api/products.ts).
    keys.entries("tv"),
    // A product's own page, with its price and its count, memory only.
    keys.branch("b-1", "product", "var-1"),
    keys.entry("var-1"),
    // Slice 3b: one proposal read alone, memory only (src/api/proposals.ts).
    keys.merchant("m-1", "proposal", "cpr-1"),
    // Slice 4a: Trouve-moi ça's catalog, a family, what shops list and the draft, memory only
    // (src/api/requests.ts, src/api/listed.ts, src/requests/draft.ts).
    keys.findSearch("téléviseur 43"),
    keys.family("fam-1"),
    keys.listed("mark-1"),
    keys.findDraft("tag-a"),
    // Slice 4b: the composer's entry, its category's schema and the buyer's own photo upload,
    // memory only (src/api/requests.ts, src/api/uploads.ts; T14).
    keys.composeEntry("fam-1"),
    keys.categorySchema("cat-1"),
    keys.myUpload("u-1"),
    // Slice 4c: a count, and one request with its budget and photos' URLs, memory only (T8, T14).
    keys.intentPreview('{"quantity":1}'),
    keys.intent("int-1"),
    // Slice 6b: the request's offers in each order, one offer, and the revisions checked, memory
    // only: prices, terms and the item's photos' signed URLs never reach the phone (T14).
    keys.matches("int-1", "received"),
    keys.matchesOf("int-1"),
    keys.theirOffer("off-1"),
    ["checked-offers"],
    // Slice 6c: a conversation's messages, either side's, memory only (T14).
    keys.thread("thr-1"),
    keys.intentThreads("int-1"),
    // Slice 7a (B22): a reservation and a review's preview, memory only (T14); never a code (T13).
    keys.reservation("res-1"),
    keys.reservationPreview('{"offerId":"off-1"}'),
    ["reservation"],
    ["reserve-unanswered"],
    ["reserve-unanswered", "prix qte-1"],
    ["my-reservations", "res-1"],
    // Slice 8a (B23): the pickup code and the purchase, memory only, never kept on the phone (T13).
    keys.pickupCode("res-1"),
    ["pickup-code"],
    keys.purchase("pur-1"),
    // Slice 10: a support case, their list and what's written and not sent, memory only
    // (src/api/support.ts, src/requests/CaseFormFlow.tsx).
    keys.supportCase("cas-1"),
    keys.supportCases(),
    keys.caseDraft("res-1"),
    keys.reviewDraft("pur-1"),
    ["purchase"],
    ["thread"],
    ["my-intents", "int-1"],
    keys.branch("b-1", "products", "active"),
    keys.merchant("m-1", "submission"),
    keys.upload("u-1"),
    ["zones", "loc-1", "extra"],
    ["zones", ""],
    ["me", "document"],
    ["search", "riz"],
  ])
    expect(isPersistedKey(key)).toBe(false);
});

test("only PERSISTED shapes are dehydrated: never an upload's signed URL, a branch's signed read URL, a search, or a query with no data", async () => {
  const client = seeded();
  await client
    .query({ queryKey: keys.localities(), queryFn: failing({ kind: "offline" }), retry: false })
    .catch(() => undefined);
  const state = dehydrate(client, persistOptions.dehydrateOptions);
  expect(state.queries.map((query) => query.queryKey[0]).sort()).toEqual(["me", "pro"]);
  expect(JSON.stringify(state)).not.toContain("signed-sentinel-41f0");
  expect(JSON.stringify(state)).not.toContain("read-sentinel-77b1");
});

test("what reaches AsyncStorage holds the account's lists and nothing else", async () => {
  await save(seeded());
  const stored = (await AsyncStorage.getItem(CACHE_KEY)) ?? "";
  expect(stored).toContain('"display_name":"Ben"');
  expect(stored).not.toContain("signed-sentinel-41f0");
  expect(stored).not.toContain("read-sentinel-77b1");
  expect(stored).not.toContain('"riz"');
});

test("a refetch that fails keeps the last answer on the phone, restored as that answer with its time", async () => {
  const client = newClient();
  await client.query({ queryKey: keys.me(), queryFn: () => Promise.resolve(fetched({ id: "me-1" })) });
  await client
    .query({ queryKey: keys.me(), queryFn: failing({ kind: "unavailable" }), retry: false, staleTime: 0 })
    .catch(() => undefined);
  expect(client.getQueryState(keys.me())?.status).toBe("error");
  await save(client);
  const back = await restored();
  expect(back.getQueryData(keys.me())).toEqual(fetched({ id: "me-1" }));
  expect(back.getQueryState(keys.me())).toEqual(expect.objectContaining({ status: "success", error: null }));
});

test("emptying the cache clears memory and the phone's storage", async () => {
  const client = seeded();
  await save(client);
  await emptyCache(client);
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});

test("emptying waits for a restore in progress, so the restore can't bring back what was emptied", async () => {
  await save(seeded());
  const client = newClient();
  const restoring = restoreCache(client, TAG);
  await emptyCache(client);
  await restoring;
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});

test("a branch's query answered NOT_FOUND loses its data, and the rest of that branch with it; other branches keep theirs (T7)", async () => {
  const client = newClient();
  client.setQueryData(keys.branch("b-1", "stock"), fetched({ items: [1] }));
  client.setQueryData(keys.branch("b-1", "profile"), fetched({ name: "Maison Awa" }));
  client.setQueryData(keys.branch("b-1", "staff"), fetched({ members: [] }));
  client.setQueryData(keys.branch("b-2", "stock"), fetched({ items: [2] }));
  const watching = new QueryObserver(client, { queryKey: keys.branch("b-1", "staff"), enabled: false });
  const seen: string[] = [];
  const stop = watching.subscribe((result) => seen.push(result.status));
  await client
    .query({ queryKey: keys.branch("b-1", "stock"), queryFn: failing({ kind: "missing", param: null }), staleTime: 0 })
    .catch(() => undefined);
  expect(client.getQueryData(keys.branch("b-1", "stock"))).toBeUndefined();
  expect(client.getQueryState(keys.branch("b-1", "profile"))).toBeUndefined();
  expect(client.getQueryData(keys.branch("b-1", "staff"))).toBeUndefined();
  expect(seen.at(-1)).toBe("error");
  expect(client.getQueryData(keys.branch("b-2", "stock"))).toEqual(fetched({ items: [2] }));
  stop();
});

/** What a query sets going by itself has been asked and answered. */
const answered = () => new Promise((resolve) => setTimeout(resolve, 20));

test("one conversation, sale or request of a branch not found is that one alone: the branch keeps the rest, and the person's own shops are read again, once (T7, T52)", async () => {
  const client = newClient();
  let asked = 0;
  const shops = {
    merchants: [{ id: "m-1" }],
    branches: [{ branch: { id: "b-1" }, capabilities: ["answer_requests", "confirm_pickups"] }],
  };
  const own = new QueryObserver(client, {
    queryKey: keys.pro(),
    queryFn: () => {
      asked += 1;
      return Promise.resolve(fetched(shops));
    },
  });
  const stop = own.subscribe(() => undefined);
  await answered();
  expect(asked).toBe(1);
  for (const one of [keys.branch("b-1", "thread", "int-1"), keys.branch("b-1", "purchase", "pur-1")]) {
    asked = 0;
    client.setQueryData(keys.branch("b-1", "reservations"), fetched({ items: [1] }));
    client.setQueryData(keys.branch("b-1", "stock"), fetched({ items: [2] }));
    client.setQueryData(one, fetched({ id: "one" }));
    const gone = () =>
      client
        .query({ queryKey: one, queryFn: failing({ kind: "missing", param: null }), staleTime: 0 })
        .catch(() => undefined);
    await gone();
    expect(client.getQueryData(one)).toBeUndefined();
    expect(client.getQueryData(keys.branch("b-1", "reservations"))).toEqual(fetched({ items: [1] }));
    expect(client.getQueryData(keys.branch("b-1", "stock"))).toEqual(fetched({ items: [2] }));
    await answered();
    expect(asked).toBe(1);
    // Asked again with nothing left of it: nothing more to learn, so no loop.
    await gone();
    await answered();
    expect(asked).toBe(1);
  }
  stop();
});

test("a conversation not found takes what's kept of requests with it, one by one, and leaves the lists and the sales (T7)", async () => {
  const client = newClient();
  const own = new QueryObserver(client, {
    queryKey: keys.pro(),
    queryFn: () =>
      Promise.resolve(
        fetched({
          merchants: [],
          branches: ["b-1", "b-2"].map((id) => ({
            branch: { id },
            capabilities: ["answer_requests", "confirm_pickups", "manage_branches"],
          })),
        }),
      ),
  });
  const leave = own.subscribe(() => undefined);
  await answered();
  const ofRequests = [
    keys.branch("b-1", "lead", "int-1"),
    keys.branch("b-1", "offer", "off-1"),
    keys.branch("b-1", "thread", "thr-2"),
  ];
  const kept = [
    // Another conversation's words, not sent: its key names its request.
    keys.branch("b-1", "thread-draft", "int-2"),
    keys.branch("b-1", "leads"),
    keys.branch("b-1", "proposal-typed", "door"),
    keys.branch("b-1", "purchase", "pur-1"),
    keys.branch("b-1", "case-draft", "cas-1"),
    keys.branch("b-2", "lead", "int-1"),
  ];
  for (const key of [...ofRequests, ...kept]) client.setQueryData(key, fetched({ of: key.join("/") }));
  const gone = keys.branch("b-1", "thread", "thr-1");
  client.setQueryData(gone, fetched({ id: "thr-1" }));
  // One of them on the screen reads again by itself: nothing of what it was stays meanwhile.
  let read = 0;
  const watching = new QueryObserver(client, {
    queryKey: ofRequests[0] ?? [],
    queryFn: () => {
      read += 1;
      return Promise.resolve(fetched({ of: "read again" }));
    },
    staleTime: Infinity,
  });
  const seen: unknown[] = [];
  const stop = watching.subscribe((result) => seen.push(result.data));
  await client
    .query({ queryKey: gone, queryFn: failing({ kind: "missing", param: null }), staleTime: 0 })
    .catch(() => undefined);
  await answered();
  expect(seen[0]).toBeUndefined();
  expect(read).toBe(1);
  expect(client.getQueryData(ofRequests[0] ?? [])).toEqual(fetched({ of: "read again" }));
  for (const key of ofRequests.slice(1)) expect(client.getQueryData(key)).toBeUndefined();
  for (const key of kept) expect(client.getQueryData(key)).toEqual(fetched({ of: key.join("/") }));
  stop();
  leave();
});

// What's opened may never have been held: a sale from the board, a conversation from a push.
test.each([
  ["held", true],
  ["opened for the first time", false],
])(
  "a conversation %s, not found because the shop is no longer the person's: their own shops, read again, drop it whole (T7, T20)",
  async (_, held) => {
    const client = newClient();
    let branches = [{ branch: { id: "b-1" }, capabilities: ["answer_requests"] }];
    const own = new QueryObserver(client, {
      queryKey: keys.pro(),
      queryFn: () => Promise.resolve(fetched({ merchants: [], branches })),
    });
    const stop = own.subscribe(() => undefined);
    await answered();
    client.setQueryData(keys.branch("b-1", "leads"), fetched({ items: [1] }));
    if (held) client.setQueryData(keys.branch("b-1", "thread", "int-1"), fetched({ id: "one" }));
    branches = [];
    await client
      .query({
        queryKey: keys.branch("b-1", "thread", "int-1"),
        queryFn: failing({ kind: "missing", param: null }),
        staleTime: 0,
      })
      .catch(() => undefined);
    await answered();
    expect(client.getQueryData(keys.branch("b-1", "leads"))).toBeUndefined();
    stop();
  },
);

test("their own shops can't be read after a conversation not found: nobody knows, so the branch goes whole (T7, T20)", async () => {
  const client = newClient();
  let works = true;
  const own = new QueryObserver(client, {
    queryKey: keys.pro(),
    queryFn: () =>
      works
        ? Promise.resolve(
            fetched({ merchants: [], branches: [{ branch: { id: "b-1" }, capabilities: ["answer_requests"] }] }),
          )
        : failing({ kind: "unavailable" })(),
    retry: false,
  });
  const stop = own.subscribe(() => undefined);
  await answered();
  client.setQueryData(keys.branch("b-1", "leads"), fetched({ items: [1] }));
  client.setQueryData(keys.branch("b-2", "leads"), fetched({ items: [2] }));
  works = false;
  await client
    .query({
      queryKey: keys.branch("b-1", "thread", "int-1"),
      queryFn: failing({ kind: "missing", param: null }),
      staleTime: 0,
    })
    .catch(() => undefined);
  await answered();
  expect(client.getQueryData(keys.branch("b-1", "leads"))).toBeUndefined();
  stop();
});

test("a conversation answered FORBIDDEN still takes the rest of its branch with it (T20)", async () => {
  const client = newClient();
  // Their own shops still list this one: a refusal empties it all the same.
  const own = new QueryObserver(client, {
    queryKey: keys.pro(),
    queryFn: () =>
      Promise.resolve(
        fetched({ merchants: [], branches: [{ branch: { id: "b-1" }, capabilities: ["answer_requests"] }] }),
      ),
  });
  const stop = own.subscribe(() => undefined);
  await answered();
  client.setQueryData(keys.branch("b-1", "leads"), fetched({ items: [1] }));
  client.setQueryData(keys.branch("b-1", "thread", "int-1"), fetched({ id: "one" }));
  await client
    .query({
      queryKey: keys.branch("b-1", "thread", "int-1"),
      queryFn: failing({ kind: "forbidden" }),
      retry: false,
      staleTime: 0,
    })
    .catch(() => undefined);
  await answered();
  expect(client.getQueryData(keys.branch("b-1", "leads"))).toBeUndefined();
  stop();
});

test("a query answered FORBIDDEN loses its data, so none of it is saved", async () => {
  const client = newClient();
  client.setQueryData(keys.me(), fetched({ id: "me-1" }));
  await client
    .query({ queryKey: keys.me(), queryFn: failing({ kind: "forbidden" }), retry: false, staleTime: 0 })
    .catch(() => undefined);
  expect(client.getQueryData(keys.me())).toBeUndefined();
  expect(dehydrate(client, persistOptions.dehydrateOptions).queries).toEqual([]);
});

test("when GET /v1/me/pro answers, a branch or merchant it no longer lists loses its data at once; the others keep theirs", async () => {
  const client = newClient();
  client.setQueryData(keys.branch("b-1", "stock"), fetched({}));
  client.setQueryData(keys.branch("b-2", "stock"), fetched({}));
  client.setQueryData(keys.branch("b-2", "movements"), fetched({}));
  client.setQueryData(keys.merchant("m-1"), fetched({}));
  client.setQueryData(keys.merchant("m-2", "staff"), fetched({}));
  client.setQueryData(keys.me(), fetched({}));
  await client.query({
    queryKey: keys.pro(),
    queryFn: () =>
      Promise.resolve(fetched({ merchants: [{ id: "m-1" }], branches: [{ branch: { id: "b-1" } }], invitations: [] })),
  });
  expect(
    client
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey)
      .sort(),
  ).toEqual([keys.branch("b-1", "stock"), keys.me(), keys.merchant("m-1"), keys.pro()].sort());
});

test("purgeLostAccess removes exactly the branches and merchants not listed", () => {
  const client = newClient();
  client.setQueryData(keys.branch("b-1", "stock"), fetched({}));
  client.setQueryData(keys.branch("b-2", "stock"), fetched({}));
  client.setQueryData(keys.merchant("m-2"), fetched({}));
  purgeLostAccess(client, { merchants: [], branches: [{ branch: { id: "b-1" } }] });
  expect(
    client
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey),
  ).toEqual([keys.branch("b-1", "stock")]);
});

test("purgeLostAccess removes a branch's leads, a lead, its offer and Offres's list once answer_requests is no longer held there, and nothing else (T20)", () => {
  const client = newClient();
  const leadKeys = [
    keys.branch("b-1", "leads"),
    keys.branch("b-1", "lead", "int-1"),
    keys.branch("b-1", "offer", "off-1", "1"),
    keys.branch("b-1", "offers"),
    keys.branch("b-1", "thread-draft", "int-1"),
  ];
  for (const key of [...leadKeys, keys.branch("b-1", "products"), keys.branch("b-1", "stock")])
    client.setQueryData(key, fetched({}));
  const all = () =>
    client
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey);
  purgeLostAccess(client, { merchants: [], branches: [{ branch: { id: "b-1" }, capabilities: ["answer_requests"] }] });
  expect(all()).toHaveLength(7);
  // A clerk made cashier: still at the branch, without answer_requests.
  purgeLostAccess(client, { merchants: [], branches: [{ branch: { id: "b-1" }, capabilities: ["confirm_pickups"] }] });
  expect(all().sort()).toEqual([keys.branch("b-1", "products"), keys.branch("b-1", "stock")].sort());
});

test("purgeLostAccess keeps a sale and a plan's sales for whoever holds the counter or publishes plans there, and drops them with both (Stage 6, slice 9)", () => {
  const client = newClient();
  const sale = keys.branch("b-1", "purchase", "p-1");
  const planned = keys.branch("b-1", "plan-purchases", "c-1");
  const board = keys.branch("b-1", "reservations");
  const kept = (capabilities: string[]) => {
    for (const key of [sale, planned, board]) client.setQueryData(key, { data: 1 });
    purgeLostAccess(client, { merchants: [], branches: [{ branch: { id: "b-1" }, capabilities }] });
    return [sale, planned, board].map((key) => client.getQueryData(key) !== undefined);
  };
  expect(kept(["confirm_pickups"])).toEqual([true, true, true]);
  expect(kept(["publish_offers"])).toEqual([true, true, false]);
  expect(kept(["adjust_stock"])).toEqual([false, false, false]);
});

test("purgeLostAccess removes Accueil's counts once none of their rights is held there (T20)", () => {
  const client = newClient();
  const kept = () => client.getQueryData(keys.branch("b-1", "dashboard")) !== undefined;
  client.setQueryData(keys.branch("b-1", "dashboard"), fetched({}));
  for (const one of [
    "confirm_pickups",
    "adjust_stock",
    "answer_requests",
    "confirm_prices",
    // Mon Bro's question to the shop (M19).
    "manage_branches",
    "view_settlements",
  ]) {
    purgeLostAccess(client, { merchants: [], branches: [{ branch: { id: "b-1" }, capabilities: [one] }] });
    expect([one, kept()]).toEqual([one, true]);
  }
  purgeLostAccess(client, { merchants: [], branches: [{ branch: { id: "b-1" }, capabilities: ["publish_offers"] }] });
  expect(kept()).toBe(false);
});

test("purgeLostAccess removes a branch's price list and the prices asked of it once confirm_prices is no longer held there, and nothing else (M08, M09, T20)", () => {
  const client = newClient();
  for (const key of [
    keys.branch("b-1", "prices"),
    keys.branch("b-1", "asked"),
    keys.branch("b-1", "asked", "var_riz"),
    keys.branch("b-1", "products"),
  ])
    client.setQueryData(key, fetched({}));
  const all = () =>
    client
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey);
  purgeLostAccess(client, { merchants: [], branches: [{ branch: { id: "b-1" }, capabilities: ["confirm_prices"] }] });
  expect(all()).toHaveLength(4);
  // A sales clerk made cashier.
  purgeLostAccess(client, { merchants: [], branches: [{ branch: { id: "b-1" }, capabilities: ["confirm_pickups"] }] });
  expect(all()).toEqual([keys.branch("b-1", "products")]);
});

test("purgeLostAccess removes the branch's money, its blocked sales and the payout account once view_settlements is no longer held there, and nothing else (M18, T20)", () => {
  const client = newClient();
  const reads = ["money", "blocked", "account", "dashboard"];
  const kept = () => reads.filter((what) => client.getQueryData(keys.branch("b-1", what)) !== undefined);
  for (const what of reads) client.setQueryData(keys.branch("b-1", what), fetched({}));
  purgeLostAccess(client, {
    merchants: [],
    branches: [{ branch: { id: "b-1" }, capabilities: ["view_settlements", "confirm_pickups"] }],
  });
  expect(kept()).toEqual(reads);
  purgeLostAccess(client, { merchants: [], branches: [{ branch: { id: "b-1" }, capabilities: ["confirm_pickups"] }] });
  expect(kept()).toEqual(["dashboard"]);
});

test("purgeLostAccess removes the shop's cases, one of them and what's written about it, once the branch's money and its management are both gone, and nothing else (M19, T20)", () => {
  const client = newClient();
  const all = [
    keys.branch("b-1", "cases"),
    keys.branch("b-1", "case", "cas_1"),
    keys.branch("b-1", "case-draft", "cas_1"),
    keys.branch("b-1", "case-news", "cas_1"),
    keys.branch("b-1", "stock"),
    keys.branch("b-2", "cases"),
  ];
  for (const key of all) client.setQueryData(key, fetched({}));
  const kept = () => all.filter((key) => client.getQueryData(key) !== undefined);
  const now = (capabilities: string[]) => {
    purgeLostAccess(client, {
      merchants: [],
      branches: [
        { branch: { id: "b-1" }, capabilities: ["adjust_stock", ...capabilities] },
        { branch: { id: "b-2" }, capabilities: ["manage_branches"] },
      ],
    });
  };
  now(["manage_branches"]);
  expect(kept()).toEqual(all);
  now(["view_settlements"]);
  expect(kept()).toEqual(all);
  now([]);
  expect(kept()).toEqual([keys.branch("b-1", "stock"), keys.branch("b-2", "cases")]);
});

test("purgeLostAccess keeps a product proposal as typed, and an answer to Studio, for whoever may propose there, and drops both with the last of those rights (M07, T20)", () => {
  const client = newClient();
  const typed = [keys.branch("b-1", "proposal-typed", "door"), keys.branch("b-1", "proposal-answer", "cpr-1", "2")];
  const holds = (...capabilities: string[]) => {
    for (const key of typed) client.setQueryData(key, { words: "typed" });
    purgeLostAccess(client, { merchants: [], branches: [{ branch: { id: "b-1" }, capabilities }] });
    return typed.filter((key) => client.getQueryData(key) !== undefined).length;
  };
  for (const task of CATALOG_TASKS) expect(holds(task)).toBe(2);
  expect(holds("confirm_pickups", "manage_branches", "view_settlements")).toBe(0);
});

test("purgeLostAccess removes a branch's reservations once confirm_pickups is no longer held there, and nothing else (T20)", () => {
  const client = newClient();
  for (const key of [
    keys.branch("b-1", "reservations"),
    keys.branch("b-1", "stock"),
    keys.branch("b-2", "reservations"),
  ])
    client.setQueryData(key, fetched({}));
  const all = () =>
    client
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey);
  const branches = (one: string[], two: string[]) => [
    { branch: { id: "b-1" }, capabilities: one },
    { branch: { id: "b-2" }, capabilities: two },
  ];
  purgeLostAccess(client, { merchants: [], branches: branches(["confirm_pickups"], ["confirm_pickups"]) });
  expect(all()).toHaveLength(3);
  // A cashier made sales clerk at one branch: still there, without confirm_pickups.
  purgeLostAccess(client, { merchants: [], branches: branches(["answer_requests"], ["confirm_pickups"]) });
  expect(all().sort()).toEqual([keys.branch("b-1", "stock"), keys.branch("b-2", "reservations")].sort());
});

test("purgeLostAccess removes a branch's reservations, a purchase and a reference searched once confirm_pickups is no longer held there, and nothing else (T20; slice 8b)", () => {
  const client = newClient();
  for (const key of [
    keys.branch("b-1", "reservations"),
    keys.branch("b-1", "purchase", "pur-1"),
    keys.branch("b-1", "purchase-reference", "R3K8-4TXD"),
    keys.branch("b-1", "stock"),
    keys.branch("b-2", "reservations"),
    keys.branch("b-2", "purchase", "pur-2"),
  ])
    client.setQueryData(key, fetched({}));
  const all = () =>
    client
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey);
  const branches = (one: string[], two: string[]) => [
    { branch: { id: "b-1" }, capabilities: one },
    { branch: { id: "b-2" }, capabilities: two },
  ];
  purgeLostAccess(client, { merchants: [], branches: branches(["confirm_pickups"], ["confirm_pickups"]) });
  expect(all()).toHaveLength(6);
  purgeLostAccess(client, { merchants: [], branches: branches(["adjust_stock"], ["confirm_pickups"]) });
  expect(all().sort()).toEqual(
    [keys.branch("b-1", "stock"), keys.branch("b-2", "reservations"), keys.branch("b-2", "purchase", "pur-2")].sort(),
  );
});

test("a restored cache gives each answer with the server's time of its last refresh (the offline read)", async () => {
  await save(seeded());
  const back = await restored();
  expect(back.getQueryData(keys.me())).toEqual({ data: { id: "me-1", display_name: "Ben" }, at });
  expect(back.getQueryData(keys.upload("u-1"))).toBeUndefined();
});

test("a cache saved for another session, or in an older shape, is dropped and deleted", async () => {
  await save(seeded(), "tag-b");
  expect((await restored()).getQueryData(keys.me())).toBeUndefined();
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();

  await persistQueryClientSave({ ...persistOptions, queryClient: seeded(), buster: "1" });
  expect((await restored()).getQueryData(keys.me())).toBeUndefined();
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();

  // Saved in the shape before every lead kept its request's reference (FQ48, BUSTER "4"): its leads
  // may have none, so it goes too.
  const before = busterFor(TAG).replace(`${BUSTER}|`, "4|");
  await persistQueryClientSave({ ...persistOptions, queryClient: seeded(), buster: before });
  expect((await restored()).getQueryData(keys.me())).toBeUndefined();
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();

  // Saved before each reservation in the buyer's list kept its product's condition and photo (the api
  // lane's PR #184, BUSTER "5"): its cards would have none, so it goes too.
  const beforeProduct = busterFor(TAG).replace(`${BUSTER}|`, "5|");
  await persistQueryClientSave({ ...persistOptions, queryClient: seeded(), buster: beforeProduct });
  expect((await restored()).getQueryData(keys.me())).toBeUndefined();
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});

test("a cache saved before the branch's reservations kept their purchase is dropped and deleted (slice 8b)", async () => {
  // Saved before M12's card kept the purchase it opens at the counter (slice 8b, BUSTER "6"): its
  // reservations have none, so it goes.
  const beforeCounter = busterFor(TAG).replace(`${BUSTER}|`, "6|");
  await persistQueryClientSave({ ...persistOptions, queryClient: seeded(), buster: beforeCounter });
  expect((await restored()).getQueryData(keys.me())).toBeUndefined();
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});

test("a cache saved before the branch's purchases kept their product's words is dropped and deleted (part 6's F39)", async () => {
  // Saved before M16's cards kept what the variant's card names and its condition (BUSTER "7").
  const beforeWords = busterFor(TAG).replace(`${BUSTER}|`, "7|");
  await persistQueryClientSave({ ...persistOptions, queryClient: seeded(), buster: beforeWords });
  expect((await restored()).getQueryData(keys.me())).toBeUndefined();
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});

test("a cache saved before a merchant kept its addresses' own checks is dropped and deleted (FQ146)", async () => {
  // Saved before (BUSTER "8"), a merchant can't say that a shop isn't verified yet.
  const beforeChecks = busterFor(TAG).replace(`${BUSTER}|`, "8|");
  await persistQueryClientSave({ ...persistOptions, queryClient: seeded(), buster: beforeChecks });
  expect((await restored()).getQueryData(keys.me())).toBeUndefined();
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});

test("a cache saved before a plan kept where the buyer's place stands is dropped and deleted (Stage 6, slice 4)", async () => {
  // Saved before (BUSTER "9"), a plan has no place at all, not even none: its page couldn't say whether to offer one.
  const beforePlace = busterFor(TAG).replace(`${BUSTER}|`, "9|");
  await persistQueryClientSave({ ...persistOptions, queryClient: seeded(), buster: beforePlace });
  expect((await restored()).getQueryData(keys.me())).toBeUndefined();
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});

test("a cache saved before a stock line's movements said where the older ones start is dropped and deleted", async () => {
  // Saved before (BUSTER "13"), fifty of them read as all there are.
  const beforeOlder = busterFor(TAG).replace(`${BUSTER}|`, "13|");
  await persistQueryClientSave({ ...persistOptions, queryClient: seeded(), buster: beforeOlder });
  expect((await restored()).getQueryData(keys.me())).toBeUndefined();
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});

test("a cache saved before a photo said its copy for a card is dropped and deleted (ADR-086)", async () => {
  // Saved before (BUSTER "14"), a card's photo would be drawn from no address.
  const beforeCards = busterFor(TAG).replace(`${BUSTER}|`, "14|");
  await persistQueryClientSave({ ...persistOptions, queryClient: seeded(), buster: beforeCards });
  expect((await restored()).getQueryData(keys.me())).toBeUndefined();
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});

test("a cache older than its life is dropped and deleted", async () => {
  await persistOptions.persister.persistClient({
    timestamp: Date.now() - MAX_AGE - 1,
    buster: busterFor(TAG),
    clientState: dehydrate(seeded(), persistOptions.dehydrateOptions),
  });
  const back = newClient();
  await persistQueryClientRestore({ ...persistOptions, queryClient: back, buster: busterFor(TAG) });
  expect(back.getQueryData(keys.me())).toBeUndefined();
  expect(await AsyncStorage.getItem(CACHE_KEY)).toBeNull();
});
