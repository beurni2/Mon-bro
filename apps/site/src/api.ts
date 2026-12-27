// The site's server-side reads of the v1 API (packages/contracts): W03's two public operations,
// `getPublicStorefront` and `listStorefrontReviews`, and W01's `getCampaign`. Each sends nothing but
// `Accept`: no cookie, no token, no visitor's header. A read answers `ok`, `missing` (the contract's
// NOT_FOUND, and its INVALID_REQUEST naming the address's id, so an unknown, an unpublished and a malformed
// link read alike: T7, T16) or `unavailable` (any other answer, a 404 or 422 without that code, a broken
// answer, or none in time), so an outage never reads as a missing page.
import { apiUrl, storagePrefix } from "./config.ts";
import { isPublicId } from "./answer.ts";
import { pickedPlan, type Plan } from "./plan.ts";
import { pickedReviews, pickedStorefront, type Reviews, type Storefront } from "./storefront.ts";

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

async function read<T>(
  kind: Kind,
  id: string,
  more: string,
  pick: (answer: unknown) => T | null,
  options: ReadOptions,
): Promise<Read<T>> {
  const base = apiUrl(options.env);
  if (base === null) return UNAVAILABLE;
  let response: Response;
  try {
    response = await (options.fetch ?? fetch)(`${base}${kind.path(id)}${more}`, {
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
  if (response.status !== 200) return (await isMissing(response, kind.param)) ? MISSING : UNAVAILABLE;
  let answer: unknown;
  try {
    answer = await response.json();
  } catch {
    return UNAVAILABLE;
  }
  const value = pick(answer);
  return value === null ? UNAVAILABLE : { kind: "ok", value };
}

/** Whether an answer other than 200 is the contract's word for a page the public can't see:
 * NOT_FOUND (404), or INVALID_REQUEST (422) naming the path's id. Any other body, such as
 * a proxy's own 404, isn't. The body is read or let go, never left open. */
async function isMissing(response: Response, idParam: string): Promise<boolean> {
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
  return response.status === 404 ? code === "NOT_FOUND" : code === "INVALID_REQUEST" && param === idParam;
}

/** What a public address opens: the operation's path for its id, the name the contract gives that id, and
 * the model its page needs of the answer. */
interface Kind<T = unknown> {
  readonly path: (id: string) => string;
  readonly param: string;
  readonly pick: (answer: unknown, storage: string | null) => T | null;
}

export const KINDS = {
  /** W03, `/boutique/<public_id>`. */
  storefront: { path: (id) => `/v1/storefronts/${encodeURIComponent(id)}`, param: "public_id", pick: pickedStorefront },
  /** W01, `/plan-offre/<public_id>`: the plan's own random id. */
  plan: { path: (id) => `/v1/campaigns/${encodeURIComponent(id)}`, param: "campaign_id", pick: pickedPlan },
} as const satisfies Record<string, Kind>;
export type PageKind = keyof typeof KINDS;

/** What an address opens. An id outside the contract's pattern is missing without a call, here as below. */
async function open<T>(kind: Kind<T>, id: string, options: ReadOptions): Promise<Read<T>> {
  if (!isPublicId(id)) return MISSING;
  const storage = storagePrefix(options.env);
  return read(kind, id, "", (answer) => kind.pick(answer, storage), options);
}

/** `getPublicStorefront`: the branch's public storefront. */
export const readStorefront = (publicId: string, options: ReadOptions = {}): Promise<Read<Storefront>> =>
  open(KINDS.storefront, publicId, options);

/** `getCampaign`: a Plan d'offre's public page, the same for everyone. */
export const readPlan = (publicId: string, options: ReadOptions = {}): Promise<Read<Plan>> =>
  open(KINDS.plan, publicId, options);

/** `listStorefrontReviews`' first page: the newest 20, with their summary. */
export async function readReviews(publicId: string, options: ReadOptions = {}): Promise<Read<Reviews>> {
  if (!isPublicId(publicId)) return MISSING;
  return read(KINDS.storefront, publicId, "/reviews", pickedReviews, options);
}

/** The request header through which proxy.ts tells the page that its own read got no usable answer, so the
 * page shows "Service indisponible" at once instead of waiting again. proxy.ts removes it from every
 * visitor's request before it sets it. */
export const PROBE_HEADER = "x-monbro-probe";

/** The outcome alone of an address's own read, for proxy.ts: "ok" when its page can show the answer. */
export async function probe(kind: PageKind, id: string, options: ReadOptions = {}): Promise<Read<unknown>["kind"]> {
  return (await open<unknown>(KINDS[kind], id, options)).kind;
}
