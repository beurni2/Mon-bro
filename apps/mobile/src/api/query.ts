// What a query or a command gives the screens: an answer's data with the server's time it came at
// (T1), which an offline screen shows as its last refresh (T52), or a FailureError carrying the
// contract's failure (src/api/failures.ts).
import type { QueryClient, QueryKey } from "@tanstack/react-query";

import { failureOf, type Failure } from "./failures.ts";
import type { ApiRequest } from "./http.ts";
import type { Send } from "./session.ts";

export type Fetched<T> = { data: T; at: string | null };

export class FailureError extends Error {
  readonly failure: Failure;
  constructor(failure: Failure) {
    super(`api: ${failure.kind}`);
    this.failure = failure;
  }
}

/** Sends a request and gives its data with the server's time, or throws its failure. An answer that
 * fails its guard is `unavailable`. */
export async function fetched<T>(
  send: Send,
  request: ApiRequest,
  guard: (value: unknown) => value is T,
): Promise<Fetched<T>> {
  const answer = await send(request);
  if (answer.kind !== "ok") throw new FailureError(failureOf(answer));
  if (!guard(answer.body)) throw new FailureError({ kind: "unavailable" });
  return { data: answer.body, at: answer.serverTime };
}

/** Changes an answer in memory where it is. It keeps the time it was received at with the server's time it
 * holds: together they say what time it is there (T1), and renewing one alone would turn the clock back. */
export function changeKept<T>(client: QueryClient, key: QueryKey, change: (kept: Fetched<T>) => Fetched<T>) {
  client.setQueryData<Fetched<T>>(key, (kept) => kept && change(kept), {
    updatedAt: client.getQueryState(key)?.dataUpdatedAt ?? 0,
  });
}

/** Whether trying again could help: never for what the server refused on its merits. */
export function retryable(error: unknown): boolean {
  if (!(error instanceof FailureError)) return false;
  return error.failure.kind === "unavailable" || error.failure.kind === "offline";
}
