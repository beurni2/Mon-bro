// The site's server-side reads of the v1 API (packages/contracts): W03's two public operations,
// `getPublicStorefront` and `listStorefrontReviews`. Each sends nothing but `Accept`: no cookie, no
// token, no visitor's header. A read answers `ok`, `missing` (the contract's NOT_FOUND, and
// INVALID_REQUEST for an id the API refuses, so an unknown, an unpublished and a malformed link read
// alike: T7, T16) or `unavailable` (any other answer, a broken one, or none in time).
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
  if (response.status === 404 || response.status === 400) return MISSING;
  if (response.status !== 200) return UNAVAILABLE;
  let answer: unknown;
  try {
    answer = await response.json();
  } catch {
    return UNAVAILABLE;
  }
  const value = pick(answer);
  return value === null ? UNAVAILABLE : { kind: "ok", value };
}

const storefrontPath = (publicId: string) => `/v1/storefronts/${encodeURIComponent(publicId)}`;

/** `getPublicStorefront`: the branch's public storefront. An id outside the contract's pattern is
 * missing without a call. */
export async function readStorefront(publicId: string, options: ReadOptions = {}): Promise<Read<Storefront>> {
  if (!isPublicId(publicId)) return MISSING;
  const storage = storagePrefix(options.env);
  return read(storefrontPath(publicId), (answer) => pickedStorefront(answer, storage), options);
}

/** Whether `getPublicStorefront` answers that the storefront doesn't exist for the public: an id
 * outside the contract's pattern, NOT_FOUND or INVALID_REQUEST. Any other outcome, an answer in time
 * or not, is for the page to show (proxy.ts). */
export async function storefrontIsMissing(publicId: string, options: ReadOptions = {}): Promise<boolean> {
  if (!isPublicId(publicId)) return true;
  return (await read(storefrontPath(publicId), () => true, options)).kind === "missing";
}

/** `listStorefrontReviews`' first page: the newest 20, with their summary. */
export async function readReviews(publicId: string, options: ReadOptions = {}): Promise<Read<Reviews>> {
  if (!isPublicId(publicId)) return MISSING;
  return read(`${storefrontPath(publicId)}/reviews`, pickedReviews, options);
}
