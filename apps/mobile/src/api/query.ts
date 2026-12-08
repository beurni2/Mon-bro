// What a query or a command gives the screens: an answer's data with the server's time it came at
// (T1), which an offline screen shows as its last refresh (T52), or a FailureError carrying the
// contract's failure (src/api/failures.ts).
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

/** Whether trying again could help: never for what the server refused on its merits. */
export function retryable(error: unknown): boolean {
  if (!(error instanceof FailureError)) return false;
  return error.failure.kind === "unavailable" || error.failure.kind === "offline";
}
