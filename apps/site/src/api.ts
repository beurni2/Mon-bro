// The site's server-side reads of the v1 API (packages/contracts): W03's two public operations,
// `getPublicStorefront` and `listStorefrontReviews`. Each sends nothing but `Accept`: no cookie, no
// token, no visitor's header. A read answers `ok`, `missing` (the contract's NOT_FOUND, and its
// INVALID_REQUEST naming the `public_id`, so an unknown, an unpublished and a malformed link read
// alike: T7, T16) or `unavailable` (any other answer, a 404 or 422 without that code, a broken
// answer, or none in time), so an outage never reads as a missing page.
import { apiUrl, storagePrefix } from "./config.ts";
import { isPublicId, pickedReviews, pickedStorefront, type Reviews, type Storefront } from "./storefront.ts";

export type Read<T> =
  { readonly kind: "ok"; readonly value: T } | { readonly kind: "missing" } | { readonly kind: "unavailable" };

export interface ReadOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly fetch?: typeof fetch;
  /** How long a read may take before it counts as unanswered. */
  readonly timeoutMs?: number;
}

/** Long enough for `dev`'s API to wake from idle (infra/api/fly.toml), short enough for a visitor. */
const TIMEOUT_MS = 10_000;

const MISSING: Read<never> = { kind: "missing" };
const UNAVAILABLE: Read<never> = { kind: "unavailable" };

async function read<T>(path: string, pick: (answer: unknown) => T | null, options: ReadOptions): Promise<Read<T>> {
  const base = apiUrl(options.env);
  if (base === null) return UNAVAILABLE;
  let response: Response;
  try {
    response = await (options.fetch ?? fetch)(`${base}${path}`, {
      method: "GET",
      headers: { accept: "application/json" },
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
    });
  } catch {
    return UNAVAILABLE;
  }
  if (response.status !== 200) return (await isMissing(response)) ? MISSING : UNAVAILABLE;
  let answer: unknown;
  try {
    answer = await response.json();
  } catch {
    return UNAVAILABLE;
  }
  const value = pick(answer);
  return value === null ? UNAVAILABLE : { kind: "ok", value };
}

/** Whether an answer other than 200 is the contract's word for a storefront the public can't see:
 * NOT_FOUND (404), or INVALID_REQUEST (422) naming the path's `public_id`. Any other body, such as
 * a proxy's own 404, isn't. The body is read or let go, never left open. */
async function isMissing(response: Response): Promise<boolean> {
  if (response.status !== 404 && response.status !== 422) {
    await response.body?.cancel().catch(() => undefined);
    return false;
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return false;
  }
  if (typeof body !== "object" || body === null) return false;
  const code = Object.hasOwn(body, "code") ? (body as { code: unknown }).code : undefined;
  const param = Object.hasOwn(body, "param") ? (body as { param: unknown }).param : undefined;
  return response.status === 404 ? code === "NOT_FOUND" : code === "INVALID_REQUEST" && param === "public_id";
}

const storefrontPath = (publicId: string) => `/v1/storefronts/${encodeURIComponent(publicId)}`;

/** `getPublicStorefront`: the branch's public storefront. An id outside the contract's pattern is
 * missing without a call. */
export async function readStorefront(publicId: string, options: ReadOptions = {}): Promise<Read<Storefront>> {
  if (!isPublicId(publicId)) return MISSING;
  const storage = storagePrefix(options.env);
  return read(storefrontPath(publicId), (answer) => pickedStorefront(answer, storage), options);
}

/** The request header through which proxy.ts tells the page that its own read of the storefront
 * got no usable answer, so the page shows "Service indisponible" at once instead of waiting again.
 * proxy.ts removes it from every visitor's request before it sets it. */
export const PROBE_HEADER = "x-monbro-storefront";

/** `getPublicStorefront`'s outcome alone, for proxy.ts: an id outside the contract's pattern is
 * missing without a call. */
export async function probeStorefront(publicId: string, options: ReadOptions = {}): Promise<Read<unknown>["kind"]> {
  if (!isPublicId(publicId)) return "missing";
  return (await read(storefrontPath(publicId), () => true, options)).kind;
}

/** `listStorefrontReviews`' first page: the newest 20, with their summary. */
export async function readReviews(publicId: string, options: ReadOptions = {}): Promise<Read<Reviews>> {
  if (!isPublicId(publicId)) return MISSING;
  return read(`${storefrontPath(publicId)}/reviews`, pickedReviews, options);
}
