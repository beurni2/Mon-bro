// One request to the API, for any operation of the contract (packages/contracts; ADR-031): the
// path's parameters encoded, the query, JSON in and out, and the server's time with every answer
// (T1): the body's `server_time` where the contract gives one, else the HTTP `Date` header the
// server sends, to the second. On a weak network a request gives up after TIMEOUT_MS; an answer
// that isn't JSON (a captive portal's page, an operator's notice) is a refusal without a body,
// never a crash. Nothing here logs a body, a header or a token (T13).
import type { Static } from "typebox";
import type { ApiError } from "@monbro/contracts";

import { API_URL, TIMEOUT_MS, type Fetch } from "../session/api.ts";

export type ErrorBody = Static<typeof ApiError>;

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type QueryValue = string | number | boolean | readonly string[] | undefined;

export type ApiRequest = {
  method: Method;
  /** The contract's path, with `{name}` for each parameter: `/v1/branches/{branch_id}/stock`. */
  path: string;
  params?: Readonly<Record<string, string>>;
  query?: Readonly<Record<string, QueryValue>>;
  body?: unknown;
  headers?: Readonly<Record<string, string>>;
};

export type Answer =
  | { kind: "ok"; status: number; body: unknown; serverTime: string | null }
  | { kind: "offline" }
  | { kind: "refused"; status: number; error: ErrorBody | null; retryAfter: number | null };

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;

function isErrorBody(value: unknown): value is ErrorBody {
  return isObject(value) && typeof value.code === "string" && value.code !== "";
}

/** The address for a request; a parameter the path names but the call doesn't give is a mistake in
 * the app, never a request with a hole in it. */
export function urlOf(
  base: string,
  path: string,
  params: Readonly<Record<string, string>> = {},
  query: Readonly<Record<string, QueryValue>> = {},
): string {
  const filled = path.replace(/\{([a-z_]+)\}/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined || value === "") throw new Error(`no value for {${name}} in ${path}`);
    if (value === "." || value === "..") throw new Error(`{${name}} can't be "${value}" in ${path}`);
    return encodeURIComponent(value);
  });
  const pairs: string[] = [];
  for (const [name, value] of Object.entries(query)) {
    if (value === undefined) continue;
    const values: readonly string[] = typeof value === "object" ? value : [String(value)];
    for (const one of values) pairs.push(`${encodeURIComponent(name)}=${encodeURIComponent(one)}`);
  }
  return `${base}${filled}${pairs.length > 0 ? `?${pairs.join("&")}` : ""}`;
}

const asInstant = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
};

function serverTimeOf(body: unknown, response: Response): string | null {
  return (isObject(body) ? asInstant(body.server_time) : null) ?? asInstant(response.headers.get("date"));
}

function retryAfterOf(response: Response): number | null {
  const seconds = Number(response.headers.get("retry-after"));
  return Number.isInteger(seconds) && seconds > 0 ? seconds : null;
}

export async function send(
  request: ApiRequest,
  fetcher: Fetch = fetch,
  base: string | null = API_URL,
): Promise<Answer> {
  if (base === null) return { kind: "refused", status: 0, error: null, retryAfter: null };
  const url = urlOf(base, request.path, request.params, request.query);
  const headers: Record<string, string> = { ...request.headers };
  if (request.body !== undefined) headers["content-type"] = "application/json";
  headers.accept = "application/json";
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, TIMEOUT_MS);
  try {
    let response: Response;
    try {
      response = await fetcher(url, {
        method: request.method,
        headers,
        ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
        signal: controller.signal,
      });
    } catch {
      return { kind: "offline" };
    }
    if (response.status === 204)
      return { kind: "ok", status: 204, body: null, serverTime: serverTimeOf(null, response) };
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      if (controller.signal.aborted) return { kind: "offline" };
      return { kind: "refused", status: response.status, error: null, retryAfter: retryAfterOf(response) };
    }
    if (response.ok) return { kind: "ok", status: response.status, body, serverTime: serverTimeOf(body, response) };
    return {
      kind: "refused",
      status: response.status,
      error: isErrorBody(body) ? body : null,
      retryAfter: retryAfterOf(response),
    };
  } finally {
    clearTimeout(timer);
  }
}
