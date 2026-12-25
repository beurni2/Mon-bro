// How a page of Le Prix du Jour reads the server (src/daily/DayFlow.tsx, src/daily/AskFlow.tsx, src/daily/useHomePrices.ts):
// whether what's shown is an older read, and the read again when a price it shows ends (T1, T2).
import type { QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import type { Fetched } from "../api/query.ts";
import { failureOf } from "../prefs/save.ts";
import { refreshedOf } from "../requests/pickupWords.ts";
import type { DayStale, DayStopped } from "../screens/Daily.tsx";

export type Read<T> = {
  data: Fetched<T> | undefined;
  error: unknown;
  fetchStatus: string;
};

/** No connection: the phone says so, or the read couldn't leave it. */
export const cut = (query: Read<unknown>, online: boolean) =>
  !online || query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");
export const unread = (query: Read<unknown>) => query.error !== null && query.fetchStatus !== "fetching";

/** How long an answer without a price is enough to say there's none, whatever happens to the next read: past
 * ten minutes, a copy can't tell what shops confirmed since. */
const NONE_HOLDS_MS = 10 * 60_000;
/** Whether « aucun prix » is known from what's shown: an answer that came lately (`age`, by the server's
 * clock), or the last one, with nothing that failed or is being read since. */
export const noneIsKnown = (query: Read<unknown>, online: boolean, age: number) =>
  age < NONE_HOLDS_MS || (!cut(query, online) && !unread(query) && query.fetchStatus !== "fetching");

/** Reads the page's query again, unless it's being read. */
export const readNow = (client: QueryClient, key: string) =>
  client.refetchQueries(
    { queryKey: JSON.parse(key) as unknown[], exact: true, type: "active" },
    { cancelRefetch: false },
  );

/** Reads the page again when a price it shows ends (`over`: how many have since the read), once for each;
 * never while another page is over it. */
export function useReadAtEnd(client: QueryClient, queryKey: readonly unknown[], over: number, focused: boolean) {
  const key = JSON.stringify(queryKey);
  useEffect(() => {
    if (focused && over > 0) void readNow(client, key);
  }, [client, focused, key, over]);
}

/** Reads the page again when it comes back into view, and when a price it shows ends. */
export function useReadAgain(client: QueryClient, queryKey: readonly unknown[], over: number, focused: boolean) {
  const key = JSON.stringify(queryKey);
  useEffect(() => {
    if (focused) void readNow(client, key);
  }, [client, focused, key]);
  useReadAtEnd(client, queryKey, over, focused);
}

/** Why the page has nothing to show yet; null once it has. */
export function stoppedOf(query: Read<unknown>, online: boolean, retry: () => void): DayStopped | null {
  if (query.data) return null;
  if (cut(query, online)) return { kind: "offline", onRetry: retry };
  return unread(query) ? { kind: "failed", onRetry: retry } : { kind: "loading" };
}

/** The page shown is an older read: the phone is offline, or the read again failed. */
export function staleOf(query: Read<unknown>, serverTime: string, online: boolean, retry: () => void): DayStale | null {
  const offline = cut(query, online);
  if (!offline && !unread(query)) return null;
  return {
    reason: offline ? "offline" : "failed",
    refreshedAt: refreshedOf(query.data?.at ?? serverTime),
    onRetry: retry,
  };
}
