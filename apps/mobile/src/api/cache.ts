// The cache the screens read through (docs/TECH-DESIGN.md section 4): TanStack Query, persisted in
// AsyncStorage so the account's lists stay readable offline, each with the server's time of its
// last refresh (T52).
// - Only the kinds on PERSISTED (src/api/keys.ts) reach the phone's storage, and only answers that
//   succeeded: never an upload's signed URL, a document, a code or a token (T13, T14), never an
//   error. AsyncStorage isn't encrypted, which is why the list is short; the tokens stay in secure
//   storage (src/session/storage.ts).
// - Commands are never queued offline: mutations run with `networkMode: "always"`, so offline they
//   fail at once instead of pausing to replay later, and no mutation is ever persisted (T52, T54).
// - One versioned key: a cache saved in another shape (BUSTER) is dropped, which keeps branch
//   previews that share Expo Go's store apart (SP1). It lives MAX_AGE on the phone, then is dropped.
// - Sign-out, sign-in and a revoked session empty it (src/session/SessionProvider.tsx). When
//   `GET /v1/me/pro` answers, every query of a branch or merchant it no longer lists is removed.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { QueryClient, type Query } from "@tanstack/react-query";

import { PERSISTED } from "./keys.ts";
import { retryable, type Fetched } from "./query.ts";

export const CACHE_KEY = "mb.cache.v1";
export const BUSTER = "1";
export const MAX_AGE = 7 * 24 * 60 * 60 * 1000;

export const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: CACHE_KEY, throttleTime: 1000 });

export function persistable(query: Query): boolean {
  return query.state.status === "success" && PERSISTED.has(String(query.queryKey[0]));
}

export const persistOptions = {
  persister,
  maxAge: MAX_AGE,
  buster: BUSTER,
  dehydrateOptions: {
    shouldDehydrateQuery: persistable,
    shouldDehydrateMutation: () => false,
  },
};

type Access = { merchants: readonly { id: string }[]; branches: readonly { branch: { id: string } }[] };

/** Removes every query of a branch or merchant the caller no longer works at (a grant revoked, a
 * branch closed), so none of it stays readable on the phone. */
export function purgeLostAccess(client: QueryClient, access: Access): void {
  const merchants = new Set(access.merchants.map((merchant) => merchant.id));
  const branches = new Set(access.branches.map((entry) => entry.branch.id));
  client.removeQueries({
    predicate: (query) => {
      const [kind, id] = query.queryKey;
      return (kind === "branch" && !branches.has(String(id))) || (kind === "merchant" && !merchants.has(String(id)));
    },
  });
}

const isAccess = (value: unknown): value is Access =>
  typeof value === "object" &&
  value !== null &&
  Array.isArray((value as Access).merchants) &&
  Array.isArray((value as Access).branches);

export function createQueryClient(): QueryClient {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        gcTime: MAX_AGE,
        staleTime: 30_000,
        retry: (count, error) => retryable(error) && count < 2,
      },
      mutations: { networkMode: "always", retry: false },
    },
  });
  client.getQueryCache().subscribe((event) => {
    if (
      event.type !== "updated" ||
      event.action.type !== "success" ||
      (event.query.queryKey as readonly unknown[])[0] !== "pro"
    )
      return;
    const data = (event.query.state.data as Fetched<unknown> | undefined)?.data;
    if (isAccess(data)) purgeLostAccess(client, data);
  });
  return client;
}

/** Empties the cache in memory and on the phone. */
export async function emptyCache(client: QueryClient): Promise<void> {
  client.clear();
  await persister.removeClient();
  await AsyncStorage.removeItem(CACHE_KEY);
}
