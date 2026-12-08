// The API, through the contract's own types (packages/contracts; ADR-031). Only the calls Stage 0's
// screens make. Nothing here logs a body, a number or a token (T13). On a weak network a call gives
// up after TIMEOUT_MS, and an answer that isn't the contract's shape (a captive portal's page, an
// operator's notice) is a refusal like any other, never a crash.
import type { Static } from "typebox";
import type { ApiError, CodeChallenge, CodeRequest, CodeVerification, Session, SignedIn } from "@monbro/contracts";

import { addressOf } from "./address.ts";

export type Challenge = Static<typeof CodeChallenge>;
export type Signed = Static<typeof SignedIn>;
export type Tokens = Pick<Static<typeof Session>, "access_token" | "refresh_token">;
export type ErrorBody = Static<typeof ApiError>;

export const DEV_API_URL = "https://monbro-api-dev.fly.dev";

/** `dev`'s API by default (the contract's server list); a build may point elsewhere, over https
 * only (or plain http to a mock on this machine), else nothing is sent (`addressOf`). Expo inlines
 * `EXPO_PUBLIC_` variables only when they're read exactly like this. */
export const API_URL: string | null = addressOf(process.env.EXPO_PUBLIC_MONBRO_API_URL, DEV_API_URL);

export const TIMEOUT_MS = 20_000;

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; kind: "offline" }
  | { ok: false; kind: "refused"; status: number; error: ErrorBody | null };

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
const isInstant = (value: unknown) => typeof value === "string" && !Number.isNaN(Date.parse(value));

export function isChallenge(value: unknown): value is Challenge {
  return (
    isObject(value) &&
    isText(value.challenge_id) &&
    typeof value.phone_suffix === "string" &&
    /^[0-9]{2}$/.test(value.phone_suffix) &&
    isInstant(value.expires_at) &&
    isInstant(value.resend_available_at) &&
    isInstant(value.server_time)
  );
}

function isSession(session: unknown): session is Static<typeof Session> {
  return (
    isObject(session) &&
    isText(session.access_token) &&
    isText(session.refresh_token) &&
    isInstant(session.access_expires_at) &&
    isInstant(session.refresh_expires_at)
  );
}

/** The app's answer to a right code: `signed_in` with a session (`client: "app"`). */
export function isSignedIn(value: unknown): value is Signed {
  return isObject(value) && value.step === "signed_in" && isSession(value.session);
}

function isErrorBody(value: unknown): value is ErrorBody {
  return isObject(value) && typeof value.code === "string";
}

async function post<T>(
  path: string,
  body: unknown,
  shape: (value: unknown) => value is T,
  fetcher: Fetch,
  headers: Record<string, string> = {},
): Promise<Result<T>> {
  if (API_URL === null) return { ok: false, kind: "refused", status: 0, error: null };
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, TIMEOUT_MS);
  try {
    let response: Response;
    try {
      response = await fetcher(`${API_URL}${path}`, {
        method: "POST",
        ...(body === undefined
          ? { headers: { ...headers, accept: "application/json" } }
          : {
              headers: { ...headers, "content-type": "application/json", accept: "application/json" },
              body: JSON.stringify(body),
            }),
        signal: controller.signal,
      });
    } catch {
      return { ok: false, kind: "offline" };
    }
    const parsed: unknown = await response.json().catch(() => null);
    if (response.ok && shape(parsed)) return { ok: true, value: parsed };
    return { ok: false, kind: "refused", status: response.status, error: isErrorBody(parsed) ? parsed : null };
  } finally {
    clearTimeout(timer);
  }
}

export function requestCode(body: Static<typeof CodeRequest>, fetcher: Fetch = fetch) {
  return post("/v1/auth/code", body, isChallenge, fetcher);
}

export function verifyCode(body: Static<typeof CodeVerification>, fetcher: Fetch = fetch) {
  return post("/v1/auth/verify", body, isSignedIn, fetcher);
}

/** Any answer at all, or none (a 204): JSON never holds a symbol. */
const isAnything = (value: unknown): value is unknown => typeof value !== "symbol";

/** Ends the session on the server (`POST /v1/auth/sign-out`). The access token lasts 15 minutes,
 * and nothing refreshes it in Stage 0, so when the server no longer accepts it (401), a new one
 * comes from the refresh token first (`POST /v1/auth/refresh`). Done when the server ended the
 * session, or will never accept these tokens again (a refresh refused with 401); otherwise the
 * tokens to try with next time, which are new ones once a refresh went through. */
export async function revoke(
  tokens: Tokens,
  installation: string,
  fetcher: Fetch = fetch,
): Promise<{ done: true } | { done: false; tokens: Tokens }> {
  const out = (access: string) =>
    post("/v1/auth/sign-out", undefined, isAnything, fetcher, { authorization: `Bearer ${access}` });
  const first = await out(tokens.access_token);
  if (first.ok) return { done: true };
  if (first.kind !== "refused" || first.status !== 401) return { done: false, tokens };
  const renewed = await post(
    "/v1/auth/refresh",
    { refresh_token: tokens.refresh_token, installation_id: installation },
    isSession,
    fetcher,
  );
  if (!renewed.ok)
    return renewed.kind === "refused" && renewed.status === 401 ? { done: true } : { done: false, tokens };
  const fresh = { access_token: renewed.value.access_token, refresh_token: renewed.value.refresh_token };
  const second = await out(fresh.access_token);
  return second.ok ? { done: true } : { done: false, tokens: fresh };
}
