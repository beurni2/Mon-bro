// The cache the screens read through (docs/TECH-DESIGN.md section 4): TanStack Query, persisted in
// AsyncStorage so the account's lists stay readable offline, each with the server's time of its
// last refresh (T52).
// - Only queries whose key has one of PERSISTED's whole shapes (src/api/keys.ts) reach the phone's
//   storage, and only with data: never an upload's signed URL, a document, a code or a token (T13,
//   T14). AsyncStorage isn't encrypted, which is why the list is short; the tokens stay in secure
//   storage (src/session/storage.ts). A query whose refetch failed keeps its last data on the phone,
//   saved as the answer it was, with its time, so a weak network never erases the offline copy.
// - A query answered NOT_FOUND or FORBIDDEN (T7) loses its data at once, in memory and so on the
//   phone, and so does every other query of the same branch or merchant: access lost reads as lost
//   everywhere. When `GET /v1/me/pro` answers, every query of a branch or merchant it no longer
//   lists is removed.
// - Commands are never queued offline: mutations run with `networkMode: "always"`, so offline they
//   fail at once instead of pausing to replay later, and no mutation is ever persisted (T52, T54).
// - The saved cache belongs to one API and one session: its buster names the cache's shape
//   (BUSTER), the API, and the session's tag (the signed-in session's random tag, or "guest"), so a
//   cache saved by another account, another API or another preview sharing Expo Go's store (SP1) is
//   dropped at launch, never shown. It lives MAX_AGE on the phone, then is dropped.
// - Sign-out, sign-in and a revoked session empty it (src/session/SessionProvider.tsx), after any
//   restore in progress has finished, so a restore can't bring back what was emptied.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { QueryCache, QueryClient, type Query } from "@tanstack/react-query";
import {
  persistQueryClientRestore,
  persistQueryClientSubscribe,
  removeOldestQuery,
  type PersistedClient,
} from "@tanstack/react-query-persist-client";

import { isPersistedKey, isPersistedPriceKey, keys } from "./keys.ts";
import { keptPlan } from "./plans.ts";
import { FailureError, retryable, type Fetched } from "./query.ts";
import { API_URL } from "../session/api.ts";

export const CACHE_KEY = "mb.cache.v1";
// "3": a branch keeps its photos by id alone (src/api/pro.ts `ownBranch`), so a cache saved before,
// with photos' addresses, is dropped at launch. "4": a stock line keeps its condition (ADR-052), so
// lines kept before, with none, are dropped and read again. "5": a lead keeps the request's short
// reference, required since the api lane's PR #153 (FQ48), so leads kept before, without one, are
// dropped and read again. "6": a reservation in the buyer's list keeps its product's condition and
// photo, required since the api lane's PR #184, so lists kept before, without them, are dropped and
// read again. "7": the branch's reservations keep their purchase's id (slice 8b: M12's reserved card
// opens M17), so reservations kept before, without one, are dropped and read again. "8": the branch's
// purchases keep what their product's card names and its condition (part 6's F39), so purchases kept
// before, without them, are dropped and read again. "9": a merchant keeps its addresses' own checks (FQ146),
// so one kept before, which can't say that a shop isn't verified yet, is dropped and read again.
// "10": a Plan d'offre keeps where the buyer's own place
// stands and what is paid now with its fees (Stage 6, slice 4), so plans kept before, without them, are dropped and
// read again.
// "11": that place names what the copy leaves out of it (its refund, the way to leave, its fees; slice 5), so plans kept
// before, without those names, are dropped and read again.
// "12": it keeps the way to its pickup (slice 6), so plans kept before, without it, are dropped and read again.
// "13": the branch's purchases and reservations say which a plan made (slice 9), which no deadline ends, so those kept
// before, which can't say it, are dropped and read again.
// "14": a stock line's movements say where the older ones start, so those kept before, which would read as all there
// are, are dropped and read again.
// "15": a product's photo says its copy for a card, and a plan its lowest price (ADR-086), so those kept before, whose
// photos would be drawn from no address, are dropped and read again.
// "16": a plan says its starting price, or that it has none, so those kept without either are dropped and read again.
// "17": a shop's own plan says it too.
// "18": Mes produits says each product's price and how many are left (ADR-089), so those kept without them are dropped
// and read again.
// "19": a branch's reservations, sales and prices keep their product's photo (ADR-088), so those kept without it, whose
// cards would say « Pas de photo », are dropped and read again.
// "20": a plan says how many pieces each buyer may take (ADR-098), so those kept before, which can't say it, are dropped
// and read again.
// "21": a branch says what it tells of itself (ADR-102): one kept before can't, and a save from it would take it away.
// "22": a branch's purchases are no longer kept as a list of their own beside its reservations (ADR-108): what's left of
// one goes.
// "23": a Plan d'achat keeps its zones by id, and one of theirs when a shop last answered (Stage 7, slice 3), so those kept
// before, without either, are dropped and read again.
export const BUSTER = "23";
export const MAX_AGE = 7 * 24 * 60 * 60 * 1000;

/** The saved cache's owner: its shape, the API and the session's tag. */
export const busterFor = (tag: string) => `${BUSTER}|${API_URL ?? "none"}|${tag}`;

/** Each saved query as the answer it last had: its data and that answer's time, never the failure
 * of a refetch since; and of a buyer's place in a plan, where it stands alone (T14). */
export function asAnswered(client: PersistedClient): PersistedClient {
  return {
    ...client,
    clientState: {
      ...client.clientState,
      queries: client.clientState.queries.map((query) => ({
        ...query,
        state: {
          ...query.state,
          status: "success",
          fetchStatus: "idle",
          error: null,
          errorUpdatedAt: 0,
          errorUpdateCount: 0,
          fetchFailureCount: 0,
          fetchFailureReason: null,
          ...(query.queryKey[0] === "plan"
            ? { data: keptPlan(query.state.data as Parameters<typeof keptPlan>[0]) }
            : {}),
        },
      })),
    },
  };
}

export const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: CACHE_KEY,
  throttleTime: 1000,
  serialize: (client) => JSON.stringify(asAnswered(client)),
  retry: removeOldestQuery,
});

export function persistable(query: Query): boolean {
  return query.state.data !== undefined && isPersistedKey(query.queryKey);
}

export const persistOptions = {
  persister,
  maxAge: MAX_AGE,
  dehydrateOptions: {
    shouldDehydrateQuery: persistable,
    shouldDehydrateMutation: () => false,
  },
};

let restoring: Promise<void> = Promise.resolve();

/** Prices kept from a time the phone's clock hasn't reached: it was set back since, so nobody knows how old
 * they are, and a price counts for 24 hours only (T2). They go; the server's answer comes instead. */
function dropAgeless(client: QueryClient): void {
  const now = Date.now();
  client.removeQueries({
    predicate: ({ queryKey, state }) => state.dataUpdatedAt > now && isPersistedPriceKey(queryKey),
  });
}

/** Restores the cache saved for this session's tag, and drops one saved for anyone else. */
export function restoreCache(client: QueryClient, tag: string): Promise<void> {
  const done = persistQueryClientRestore({ ...persistOptions, queryClient: client, buster: busterFor(tag) })
    .then(() => {
      dropAgeless(client);
    })
    .catch(() => undefined);
  restoring = done;
  return done;
}

/** Saves the cache under this session's tag as it changes; answers the way to stop. */
export function saveCache(client: QueryClient, tag: string): () => void {
  return persistQueryClientSubscribe({ ...persistOptions, queryClient: client, buster: busterFor(tag) });
}

type Access = {
  merchants: readonly { id: string }[];
  branches: readonly { branch: { id: string }; capabilities?: readonly string[] }[];
};

/** A branch's data that also needs a capability there, not just working there: its leads, a lead, its
 * offer and its thread with the buyer are read only with `answer_requests` (M05, M06; the contract's
 * listLeads, getLead, getBranchOffer, listThreadMessages; T20), so they go once the caller no longer holds it, even while still at the
 * branch (a clerk made cashier). */
const NEEDS: ReadonlyMap<string, string | readonly string[]> = new Map<string, string | readonly string[]>([
  ["leads", "answer_requests"],
  ["lead", "answer_requests"],
  ["offer", "answer_requests"],
  ["offers", "answer_requests"],
  // Slice 6c: the branch's side of a thread with a buyer (M06 / Conversation; the contract's
  // listThreadMessages for staff).
  ["thread", "answer_requests"],
  // What the branch wrote there and hasn't sent (src/requests/keptWords.ts), in memory alone.
  ["thread-draft", "answer_requests"],
  // Slice 7c: the branch's reservations (M12; the contract's listBranchReservations), read only with
  // `confirm_pickups`.
  ["reservations", "confirm_pickups"],
  // Slice 8b: one of the branch's purchases at the counter, and the counter's search (M16, M17; the
  // contract's listBranchPurchases, getBranchPurchase), read only with `confirm_pickups`; those a Plan d'offre made also
  // with `publish_offers` (Stage 6, slice 9), one at a time or a plan's own: M17 shows no other to them.
  ["purchase", ["confirm_pickups", "publish_offers"]],
  ["plan-purchases", ["confirm_pickups", "publish_offers"]],
  ["purchase-reference", "confirm_pickups"],
  // Handoff 4's part 6 (M20, F47): the fiche as typed and not saved, only for whoever may change it.
  ["fiche-typed", "manage_branches"],
  ["hours-typed", "manage_branches"],
  // A save of the fiche nobody saw end (src/pro/FicheFlow.tsx).
  ["fiche-unsure", "manage_branches"],
  // M07's proposal and its answer to Studio as typed and not sent (src/pro/ProposalsFlow.tsx), for whoever may propose:
  // src/pro/words.ts `CATALOG_TASKS`.
  ["proposal-typed", ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock"]],
  ["proposal-answer", ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock"]],
  // Slice 8d: Accueil's counts (M04; the contract's getBranchDashboard), each for one of these rights:
  // they go once none is held, and Accueil shows none without its own (src/pro/homeWords.ts).
  [
    "dashboard",
    ["confirm_pickups", "adjust_stock", "answer_requests", "confirm_prices", "manage_branches", "view_settlements"],
  ],
  // A product's own page (M07; src/pro/ProductPageFlow.tsx), for whoever may change it: `CATALOG_TASKS` too.
  ["product", ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock"]],
  // Stage 3, slice 3: the branch's price list (M08; the contract's listBranchPrices).
  ["prices", "confirm_prices"],
  // Those unticked or confirmed today (src/pro/PricesFlow.tsx), in memory alone.
  ["decided-prices", "confirm_prices"],
  // Slice 6: the prices asked of the branch, and one pack's (M09; the contract's listBranchPriceInquiries).
  ["asked", "confirm_prices"],
  // Stage 4, slice 4: the branch's money and what blocks it (M18; the contract's getBranchFinances).
  ["money", "view_settlements"],
  ["blocked", "view_settlements"],
  ["account", "view_settlements"],
  // Slice 6a: the shop's cases (M19; the contract's listBranchCases): a sale's for whoever manages the branch, a
  // payout's for whoever follows its money. Which of them shows is decided again at each look (src/pro/caseWords.ts).
  ["cases", ["manage_branches", "view_settlements"]],
  ["case", ["manage_branches", "view_settlements"]],
  ["case-draft", ["manage_branches", "view_settlements"]],
  ["case-news", ["manage_branches", "view_settlements"]],
  // Stage 6, slice 7: whether the branch may publish a Plan d'offre, and a draft checked (M13; the contract's
  // getBranchCampaignReadiness, previewBranchCampaign).
  ["plan-readiness", "publish_offers"],
  ["plan-check", "publish_offers"],
  // Slice 8: the branch's plans, and one of them (Produits, M14, M15; the contract's listBranchCampaigns,
  // getBranchCampaign).
  ["plans", ["publish_offers", "view_settlements"]],
  ["plan", ["publish_offers", "view_settlements"]],
  // Stage 7, slice 6: the Plans d'achat this branch could answer, and one of them (Accueil, M23; the contract's
  // listBranchBuyingPlans, getBranchBuyingPlan).
  ["wanteds", ["answer_requests", "publish_offers"]],
  ["wanted", ["answer_requests", "publish_offers"]],
]);

/** Mes produits is read by anyone at the branch, its prices only by whoever may give them (ADR-090): a copy that holds one
 * goes with that right, and is read again without. */
const holdsPrices = (data: unknown): boolean =>
  ((data as Fetched<{ items: readonly { price?: unknown }[] }> | undefined)?.data.items ?? []).some(
    (one) => one.price !== undefined,
  );

/** Removes every query of a branch or merchant the caller no longer works at (a grant revoked, a
 * branch closed), and a branch's data whose capability the caller no longer holds there (`NEEDS`),
 * so none of it stays readable on the phone. */
export function purgeLostAccess(client: QueryClient, access: Access): void {
  const merchants = new Set(access.merchants.map((merchant) => merchant.id));
  const branches = new Map(access.branches.map((entry) => [entry.branch.id, entry.capabilities ?? []]));
  client.removeQueries({
    predicate: (query) => {
      const [kind, id, what] = query.queryKey;
      if (kind === "merchant") return !merchants.has(String(id));
      if (kind !== "branch") return false;
      const held = branches.get(String(id));
      if (held === undefined) return true;
      if (what === "products" && !held.includes("confirm_prices") && holdsPrices(query.state.data)) return true;
      const needs = typeof what === "string" ? NEEDS.get(what) : undefined;
      return needs !== undefined && ![needs].flat().some((need) => held.includes(need));
    },
  });
}

const isAccess = (value: unknown): value is Access =>
  typeof value === "object" &&
  value !== null &&
  Array.isArray((value as Access).merchants) &&
  Array.isArray((value as Access).branches);

const lostAccess = (error: unknown): error is FailureError =>
  error instanceof FailureError && (error.failure.kind === "missing" || error.failure.kind === "forbidden");

/** What a branch reads of one buyer's request: not found, one of them takes the others along, since which request each is
 * about isn't in its key (T7). */
const OF_A_REQUEST: ReadonlySet<unknown> = new Set(["lead", "offer", "thread"]);

/** The things of a branch found missing that the person's own shops were already read again for. */
const askedFor = new WeakSet<Query>();

/** Everything of a branch or a merchant goes, and what's on the screen shows `error`. Nothing is fetched again by this,
 * so a screen can't loop on it. */
function forgetAll(client: QueryClient, failed: Query, error: FailureError): void {
  for (const query of client.getQueryCache().findAll({ queryKey: failed.queryKey.slice(0, 2) })) {
    if (query === failed || query.state.data === undefined) continue;
    if (query.getObserversCount() === 0) client.getQueryCache().remove(query);
    else query.setState({ data: undefined, dataUpdatedAt: 0, status: "error", error, errorUpdatedAt: Date.now() });
  }
}

/** One thing of a branch's (`["branch", id, "purchase", …]`) not found: it can end while the shop goes on, so the lists
 * stay (T52), and what's on the screen of the same request is read again. The same answer comes to someone who no longer
 * works there (T7): their own shops, read again at once, say so and drop the branch (`purgeLostAccess`; T20). When they
 * can't be read, nobody knows, and the branch goes as for a list. */
function forgetOne(client: QueryClient, failed: Query, error: FailureError): void {
  const [, id, what] = failed.queryKey;
  if (OF_A_REQUEST.has(what))
    void client.resetQueries({
      predicate: (query) =>
        query !== failed &&
        query.queryKey[0] === "branch" &&
        query.queryKey[1] === id &&
        OF_A_REQUEST.has(query.queryKey[2]) &&
        query.state.data !== undefined,
    });
  void client.refetchQueries({ queryKey: keys.pro(), exact: true }).then(() => {
    if (client.getQueryState(keys.pro())?.status !== "success") forgetAll(client, failed, error);
  });
}

/** A query answered NOT_FOUND or FORBIDDEN: its data goes, and with it every other query of the same
 * branch or merchant (`forgetAll`), unless it's one thing of a branch's that isn't found (`forgetOne`), asked about once
 * while it stays missing. */
function forget(client: QueryClient, failed: Query, error: FailureError): void {
  const held = failed.state.data !== undefined;
  failed.setState({ data: undefined, dataUpdatedAt: 0 });
  const [kind, , , one] = failed.queryKey;
  if (kind !== "branch" && kind !== "merchant") return;
  if (kind === "merchant" || one === undefined || error.failure.kind !== "missing") {
    forgetAll(client, failed, error);
    return;
  }
  if (!held && askedFor.has(failed)) return;
  askedFor.add(failed);
  forgetOne(client, failed, error);
}

export function createQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (lostAccess(error)) forget(client, query as Query, error);
      },
      onSuccess: (data, query) => {
        if (query.queryKey[0] !== "pro") return;
        const access = (data as Fetched<unknown> | undefined)?.data;
        if (isAccess(access)) purgeLostAccess(client, access);
      },
    }),
    defaultOptions: {
      queries: {
        gcTime: MAX_AGE,
        staleTime: 30_000,
        retry: (count, error) => retryable(error) && count < 2,
      },
      mutations: { networkMode: "always", retry: false },
    },
  });
  return client;
}

/** Empties the cache in memory and on the phone, once any restore in progress has finished. */
export async function emptyCache(client: QueryClient): Promise<void> {
  await restoring;
  client.clear();
  await persister.removeClient();
  await AsyncStorage.removeItem(CACHE_KEY);
}
