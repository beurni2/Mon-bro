// The bearer token on every request (ADR-008). A request takes the stored access token; when the
// server answers 401, one refresh (`POST /v1/auth/refresh`, with the refresh token and the
// installation's id) serves every request waiting on a 401, its new tokens saved before any request
// uses them, and each request is sent once more. A request that comes back 401 after another
// already refreshed is sent again with the new token, without a second refresh.
//
// A refresh the server refuses with 401 means the session is over: revoked, recovered on another
// phone (T21), or past its life. The phone then signs out once (`TokenStore.ended`, which clears
// the account and the cache), and the requests answer 401. A refresh that can't reach the server
// leaves the tokens as they are and the request answers offline; the contract keeps the old
// refresh token good for 30 seconds from this installation, so a refresh whose answer was lost can
// be tried again. Without a stored session a request goes without a token, as a guest's does, and
// a 401 refreshes nothing. No token is ever logged (T13).
import type { Static } from "typebox";
import type { Session } from "@monbro/contracts";

import { send, type Answer, type Request } from "./http.ts";
import { API_URL, type Fetch } from "../session/api.ts";

export type SessionBody = Static<typeof Session>;
export type Tokens = { access_token: string; refresh_token: string };

export interface TokenStore {
  read(): Promise<Tokens | null>;
  /** Saves a refresh's new tokens; does nothing if the phone signed out meanwhile. */
  save(session: SessionBody): Promise<void>;
  installation(): Promise<string>;
  /** The session is over: sign the phone out and empty the cache, without calling the server. */
  ended(): Promise<void>;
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

/** How a refresh went: renewed, over, offline, or failed with the server's own answer. */
type Outcome = { kind: "renewed" } | { kind: "ended" } | { kind: "offline" } | { kind: "failed"; answer: Answer };

export type Send = (request: Request) => Promise<Answer>;

export function authorized(store: TokenStore, fetcher: Fetch = fetch, base: string | null = API_URL): Send {
  let refreshing: Promise<Outcome> | null = null;

  async function refresh(tokens: Tokens): Promise<Outcome> {
    const answer = await send(
      {
        method: "POST",
        path: "/v1/auth/refresh",
        body: { refresh_token: tokens.refresh_token, installation_id: await store.installation() },
      },
      fetcher,
      base,
    );
    if (answer.kind === "offline") return { kind: "offline" };
    if (answer.kind === "refused") {
      if (answer.status !== 401) return { kind: "failed", answer };
      await store.ended();
      return { kind: "ended" };
    }
    if (!isSessionBody(answer.body))
      return { kind: "failed", answer: { kind: "refused", status: answer.status, error: null, retryAfter: null } };
    await store.save(answer.body);
    return { kind: "renewed" };
  }

  function sharedRefresh(tokens: Tokens): Promise<Outcome> {
    refreshing ??= refresh(tokens).finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  const withToken = (request: Request, tokens: Tokens | null): Request =>
    tokens === null
      ? request
      : { ...request, headers: { ...request.headers, authorization: `Bearer ${tokens.access_token}` } };

  return async (request) => {
    const tokens = await store.read();
    const first = await send(withToken(request, tokens), fetcher, base);
    if (tokens === null || first.kind !== "refused" || first.status !== 401) return first;
    const now = await store.read();
    if (now !== null && now.access_token !== tokens.access_token) return send(withToken(request, now), fetcher, base);
    if (now === null) return first;
    const outcome = await sharedRefresh(now);
    switch (outcome.kind) {
      case "offline":
        return { kind: "offline" };
      case "ended":
        return first;
      case "failed":
        return outcome.answer;
      case "renewed":
        return send(withToken(request, await store.read()), fetcher, base);
    }
  };
}
