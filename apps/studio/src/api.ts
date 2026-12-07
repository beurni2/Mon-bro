// Studio's server-side client for the v1 API (packages/contracts). Each call names its operation,
// as the contract does; types come from the contract's TypeBox schemas, so a change there fails
// Studio's typecheck. Errors keep the contract's codes; Studio decides from the code, never from
// the message (the contract's Error schema).
import type { Static } from "typebox";
import type {
  ApiError,
  CodeChallenge,
  SecondFactorEnrollment,
  Session,
  SignedIn,
  SignInStep,
  StudioOverview,
} from "@monbro/contracts";

import { apiUrl, mockMode } from "./config.ts";

export type CodeChallengeBody = Static<typeof CodeChallenge>;
export type SignInStepBody = Static<typeof SignInStep>;
export type SignedInBody = Static<typeof SignedIn>;
export type SessionBody = Static<typeof Session>;
export type EnrollmentBody = Static<typeof SecondFactorEnrollment>;
export type OverviewBody = Static<typeof StudioOverview>;
export type ApiErrorBody = Static<typeof ApiError>;

/** The operations Studio calls so far, by the contract's operation id. */
export type OperationId =
  | "requestSignInCode"
  | "verifySignInCode"
  | "enrollSecondFactor"
  | "verifySecondFactor"
  | "refreshSession"
  | "signOut"
  | "getStudioOverview";

export type ApiResult<T> =
  | { readonly ok: true; readonly status: number; readonly data: T }
  | { readonly ok: false; readonly kind: "error"; readonly status: number; readonly error: ApiErrorBody }
  | { readonly ok: false; readonly kind: "unreachable" };

export interface CallOptions {
  readonly method: "get" | "post";
  readonly path: string;
  readonly body?: unknown;
  readonly token?: string | undefined;
  /** The `mb_mock` cookie's value: honoured only in mock mode (src/config.ts). */
  readonly mock?: string | undefined;
  readonly fetch?: typeof fetch;
  readonly env?: NodeJS.ProcessEnv;
}

const TIMEOUT_MS = 10_000;

/** Calls one operation. A network failure, a timeout, or an answer that isn't the contract's
 * error body is `unreachable`: Studio then shows that the service didn't answer, never a guess. */
export async function call<T>(operation: OperationId, options: CallOptions): Promise<ApiResult<T>> {
  const env = options.env ?? process.env;
  const headers: Record<string, string> = { accept: "application/json" };
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (options.token !== undefined) headers["authorization"] = `Bearer ${options.token}`;
  const prefer = mockMode(env) ? mockPrefer(options.mock, operation) : undefined;
  if (prefer !== undefined) headers["prefer"] = prefer;
  let response: Response;
  try {
    response = await (options.fetch ?? fetch)(`${apiUrl(env)}${options.path}`, {
      method: options.method.toUpperCase(),
      headers,
      body: options.body === undefined ? null : JSON.stringify(options.body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, kind: "unreachable" };
  }
  if (response.ok) {
    if (response.status === 204) return { ok: true, status: 204, data: undefined as T };
    try {
      return { ok: true, status: response.status, data: (await response.json()) as T };
    } catch {
      return { ok: false, kind: "unreachable" };
    }
  }
  try {
    const error: unknown = await response.json();
    if (isErrorBody(error)) return { ok: false, kind: "error", status: response.status, error };
  } catch {
    // Not the contract's error body: below.
  }
  return { ok: false, kind: "unreachable" };
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record["code"] === "string" && typeof record["message"] === "string";
}

/** The mock's `Prefer` header for an operation, from the `mb_mock` cookie: a JSON object of
 * operation ids and Prism's values ("example=second_factor", "code=422, example=CODE_INVALID"). */
export function mockPrefer(cookie: string | undefined, operation: OperationId): string | undefined {
  if (cookie === undefined) return undefined;
  try {
    const choices: unknown = JSON.parse(cookie);
    if (typeof choices !== "object" || choices === null) return undefined;
    const value = (choices as Record<string, unknown>)[operation];
    return typeof value === "string" && /^[\w=, .-]{1,80}$/u.test(value) ? value : undefined;
  } catch {
    return undefined;
  }
}
