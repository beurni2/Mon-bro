// The API, through the contract's own types (packages/contracts; ADR-031). Only the calls Stage 0's
// screens make. Nothing here logs a body, a number or a token (T13). On a weak network a call gives
// up after TIMEOUT_MS, and an answer that isn't the contract's shape (a captive portal's page, an
// operator's notice) is a refusal like any other, never a crash.
import type { Static } from "typebox";
import type { ApiError, CodeChallenge, CodeRequest, CodeVerification, SignedIn } from "@monbro/contracts";

export type Challenge = Static<typeof CodeChallenge>;
export type Signed = Static<typeof SignedIn>;
export type ErrorBody = Static<typeof ApiError>;

/** `dev`'s API by default (the contract's server list); a build may point elsewhere. Expo inlines
 * `EXPO_PUBLIC_` variables only when they're read exactly like this. */
const fromBuild: unknown = process.env.EXPO_PUBLIC_MONBRO_API_URL;
export const API_URL: string =
  typeof fromBuild === "string" && fromBuild !== "" ? fromBuild : "https://monbro-api-dev.fly.dev";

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

/** The app's answer to a right code: `signed_in` with a session (`client: "app"`). */
export function isSignedIn(value: unknown): value is Signed {
  if (!isObject(value) || value.step !== "signed_in" || !isObject(value.session)) return false;
  const { session } = value;
  return (
    isText(session.access_token) &&
    isText(session.refresh_token) &&
    isInstant(session.access_expires_at) &&
    isInstant(session.refresh_expires_at)
  );
}

function isErrorBody(value: unknown): value is ErrorBody {
  return isObject(value) && typeof value.code === "string";
}

async function post<T>(
  path: string,
  body: unknown,
  shape: (value: unknown) => value is T,
  fetcher: Fetch,
): Promise<Result<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, TIMEOUT_MS);
  try {
    let response: Response;
    try {
      response = await fetcher(`${API_URL}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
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

export function signOut(accessToken: string, fetcher: Fetch = fetch) {
  return fetcher(`${API_URL}/v1/auth/sign-out`, {
    method: "POST",
    headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
  }).then(
    () => undefined,
    () => undefined,
  );
}
