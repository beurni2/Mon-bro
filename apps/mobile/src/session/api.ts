// The API, through the contract's own types (packages/contracts; ADR-031). Only the calls Stage 0's
// screens make. Nothing here logs a body, a number or a token (T13).
import type { Static } from "typebox";
import type { ApiError, CodeChallenge, CodeRequest, CodeVerification, SignInStep } from "@monbro/contracts";

export type Challenge = Static<typeof CodeChallenge>;
export type Step = Static<typeof SignInStep>;
export type ErrorBody = Static<typeof ApiError>;

/** `dev`'s API by default (the contract's server list); a build may point elsewhere. Expo inlines
 * `EXPO_PUBLIC_` variables only when they're read exactly like this. */
const fromBuild: unknown = process.env.EXPO_PUBLIC_MONBRO_API_URL;
export const API_URL: string =
  typeof fromBuild === "string" && fromBuild !== "" ? fromBuild : "https://monbro-api-dev.fly.dev";

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; kind: "offline" }
  | { ok: false; kind: "refused"; status: number; error: ErrorBody | null };

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

async function post<T>(path: string, body: unknown, fetcher: Fetch, signal?: AbortSignal): Promise<Result<T>> {
  let response: Response;
  try {
    response = await fetcher(`${API_URL}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
  } catch {
    return { ok: false, kind: "offline" };
  }
  const parsed: unknown = await response.json().catch(() => null);
  if (response.ok) return { ok: true, value: parsed as T };
  const error = isErrorBody(parsed) ? parsed : null;
  return { ok: false, kind: "refused", status: response.status, error };
}

function isErrorBody(value: unknown): value is ErrorBody {
  return typeof value === "object" && value !== null && typeof (value as { code?: unknown }).code === "string";
}

export function requestCode(body: Static<typeof CodeRequest>, fetcher: Fetch = fetch) {
  return post<Challenge>("/v1/auth/code", body, fetcher);
}

export function verifyCode(body: Static<typeof CodeVerification>, fetcher: Fetch = fetch) {
  return post<Step>("/v1/auth/verify", body, fetcher);
}

export function signOut(accessToken: string, fetcher: Fetch = fetch) {
  return fetcher(`${API_URL}/v1/auth/sign-out`, {
    method: "POST",
    headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
  }).then(
    () => undefined,
    () => undefined,
  );
}
