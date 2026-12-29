// The bearer token on every request (ADR-008). A request takes the stored access token; when the
// server answers 401, one refresh (`POST /v1/auth/refresh`, with the refresh token and the
// installation's id) serves every request of that session waiting on a 401, its new tokens saved
// before any request uses them, and each request is sent once more. A request that comes back 401
// after another already refreshed the same session is sent again with the new token, without a
// second refresh.
//
// Every request is tied to the session it started under, by the store's generation
// (src/session/storage.ts): a request whose session was signed out, or replaced by another
// account's, meanwhile is never sent again, with any token; a refresh's tokens are saved only into
// the session they renew; and only that session can be ended.
//
// A refresh the server refuses with UNAUTHENTICATED means the session is over: revoked, recovered on
// another phone (T21), or past its life. The phone then signs out once (`TokenStore.ended`, which
// clears the account and the cache), and the requests answer 401. Any other refusal, a 401 without
// the contract's body among them (an intermediary's page), changes nothing. A refresh that can't
// reach the server is tried once more at once; if that fails too, the tokens stay as they are and the
// request answers offline. The next request tries again with the same refresh token, minutes or days
// later: a refresh whose answer was lost is answered anew to this installation while nobody has used
// the tokens it gave (ADR-080). If the phone's secure storage can't be read, a request goes as a
// guest's; if a refresh's tokens can't be saved, the request reads as unavailable. Without a stored
// session a request goes without a token, as a guest's does, and a 401 refreshes nothing. No token is
// ever logged (T13).
import type { Static } from "typebox";
import type { Session } from "@monbro/contracts";

import { send, type Answer, type ApiRequest } from "./http.ts";
import { API_URL, type Fetch } from "../session/api.ts";

export type SessionBody = Static<typeof Session>;
export type Tokens = { access_token: string; refresh_token: string };
/** The stored tokens, with the generation of the session they belong to. */
export type Held = { tokens: Tokens; generation: number };

export interface TokenStore {
  read(): Promise<Held | null>;
  /** Saves a refresh's new tokens, only into the session `held` came from, still stored, in the same
   * generation, with the refresh token that was sent. Answers whether it saved them. */
  save(held: Held, session: SessionBody): Promise<boolean>;
  installation(): Promise<string>;
  /** The session `held` came from is over: if it's still the one stored, sign the phone out and
   * empty the cache, without calling the server. */
  ended(held: Held): Promise<void>;
}

const isText = (value: unknown) => typeof value === "string" && value !== "";
const isInstant = (value: unknown) => typeof value === "string" && !Number.isNaN(Date.parse(value));

export function isSessionBody(value: unknown): value is SessionBody {
  if (typeof value !== "object" || value === null) return false;
  const fields = value as Record<string, unknown>;
  return (
    isText(fields.access_token) &&
    isText(fields.refresh_token) &&
    isInstant(fields.access_expires_at) &&
    isInstant(fields.refresh_expires_at) &&
    isInstant(fields.server_time)
  );
}

/** How a refresh went: renewed, over, offline, overtaken (the session changed meanwhile), or failed
 * with an answer to give. */
type Outcome =
  | { kind: "renewed" }
  | { kind: "ended" }
  | { kind: "offline" }
  | { kind: "overtaken" }
  | { kind: "failed"; answer: Answer };

const unavailable = (status: number): Answer => ({ kind: "refused", status, error: null, retryAfter: null });

export type Send = (request: ApiRequest) => Promise<Answer>;

/** The phone's `fetch`, looked up at each request rather than once when the client is made, so
 * whatever stands in for it later (the tests' fake network) is the one used. */
const globalFetch: Fetch = (input, init) => fetch(input, init);

export function authorized(store: TokenStore, fetcher: Fetch = globalFetch, base: string | null = API_URL): Send {
  let refreshing: { token: string; outcome: Promise<Outcome> } | null = null;

  const held = () => store.read().catch(() => null);

  async function refresh(from: Held): Promise<Outcome> {
    let installation: string;
    try {
      installation = await store.installation();
    } catch {
      return { kind: "failed", answer: unavailable(0) };
    }
    const request: ApiRequest = {
      method: "POST",
      path: "/v1/auth/refresh",
      body: { refresh_token: from.tokens.refresh_token, installation_id: installation },
    };
    let answer = await send(request, fetcher, base);
    if (answer.kind === "offline") answer = await send(request, fetcher, base);
    if (answer.kind === "offline") return { kind: "offline" };
    if (answer.kind === "refused") {
      if (answer.status !== 401 || answer.error?.code !== "UNAUTHENTICATED") return { kind: "failed", answer };
      await store.ended(from).catch(() => undefined);
      return { kind: "ended" };
    }
    if (!isSessionBody(answer.body)) return { kind: "failed", answer: unavailable(answer.status) };
    const saved = await store.save(from, answer.body).catch(() => null);
    if (saved === null) return { kind: "failed", answer: unavailable(answer.status) };
    return saved ? { kind: "renewed" } : { kind: "overtaken" };
  }

  /** One refresh at a time for a refresh token: requests that find the same tokens expired share it. */
  function sharedRefresh(from: Held): Promise<Outcome> {
    if (refreshing?.token === from.tokens.refresh_token) return refreshing.outcome;
    const current = {
      token: from.tokens.refresh_token,
      outcome: refresh(from).finally(() => {
        if (refreshing === current) refreshing = null;
      }),
    };
    refreshing = current;
    return current.outcome;
  }

  const withToken = (request: ApiRequest, tokens: Tokens | null): ApiRequest =>
    tokens === null
      ? request
      : { ...request, headers: { ...request.headers, authorization: `Bearer ${tokens.access_token}` } };

  return async (request) => {
    const first = await held();
    const answer = await send(withToken(request, first?.tokens ?? null), fetcher, base);
    if (first === null || answer.kind !== "refused" || answer.status !== 401) return answer;
    const now = await held();
    if (now === null || now.generation !== first.generation) return answer;
    if (now.tokens.access_token !== first.tokens.access_token)
      return send(withToken(request, now.tokens), fetcher, base);
    const outcome = await sharedRefresh(now);
    switch (outcome.kind) {
      case "offline":
        return { kind: "offline" };
      case "ended":
      case "overtaken":
        return answer;
      case "failed":
        return outcome.answer;
      case "renewed": {
        const after = await held();
        if (after === null || after.generation !== first.generation) return answer;
        return send(withToken(request, after.tokens), fetcher, base);
      }
    }
  };
}
