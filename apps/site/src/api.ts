// The site's server-side calls to the v1 API (packages/contracts): W03's two public operations,
// `getPublicStorefront` and `listStorefrontReviews`, the recording a shop made of itself (`getShopRecording`), W01's
// `getCampaign`, and W04's `getBuyingPlan` and `listBuyingPlanProposals`. Each sends nothing but `Accept`: no cookie, no
// token, no visitor's header. A read answers `ok`, `missing` (the contract's NOT_FOUND, and its INVALID_REQUEST naming
// the address's id, so an unknown, an unpublished and a malformed link read alike: T7, T16) or `unavailable` (any other
// answer, a 404 or 422 without that code, a broken answer, or none in time), so an outage never reads as a missing page.
// And its one write, a visit counted.
import type { StorefrontVisit } from "@monbro/contracts";
import type { Static } from "typebox";

import { apiUrl, storagePrefix } from "./config.ts";
import { field, isPublicId, record, storedUrl } from "./answer.ts";
import { pickedBuyingPlan, pickedOffers, type BuyingPlan, type Offers } from "./buying-plan.ts";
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
  kind: Pick<Kind, "path" | "param">,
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
  /** W04, `/plan-achat/<public_id>`: the plan's own random id. */
  buyingPlan: {
    path: (id) => `/v1/buying-plans/${encodeURIComponent(id)}`,
    param: "buying_plan_id",
    pick: pickedBuyingPlan,
  },
} as const satisfies Record<string, Kind>;
export type PageKind = keyof typeof KINDS;

/** The sound behind W03's button, by its details' id: no page of its own. */
const RECORDING = {
  path: (id: string) => `/v1/product-details/${encodeURIComponent(id)}/recording`,
  param: "details_id",
};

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

/** `getBuyingPlan`: a Plan d'achat's public page, the same for everyone. */
export const readBuyingPlan = (publicId: string, options: ReadOptions = {}): Promise<Read<BuyingPlan>> =>
  open(KINDS.buyingPlan, publicId, options);

/** The most offers the contract gives at once: far more than a plan has shops. */
const OFFERS_ASKED = 100;

/** How long the plan waits for them: a messenger doesn't wait long for a link's words, which are the plan's alone. */
const OFFERS_TIMEOUT_MS = 4_000;

/** `listBuyingPlanProposals`: what shops answered a Plan d'achat, its first hundred. */
export async function readOffers(publicId: string, options: ReadOptions = {}): Promise<Read<Offers>> {
  if (!isPublicId(publicId)) return MISSING;
  const storage = storagePrefix(options.env);
  const pick = (answer: unknown) => pickedOffers(answer, storage);
  const more = `/proposals?limit=${String(OFFERS_ASKED)}`;
  return read(KINDS.buyingPlan, publicId, more, pick, { timeoutMs: OFFERS_TIMEOUT_MS, ...options });
}

/** `listStorefrontReviews`' first page: the newest 20, with their summary. */
export async function readReviews(publicId: string, options: ReadOptions = {}): Promise<Read<Reviews>> {
  if (!isPublicId(publicId)) return MISSING;
  return read(KINDS.storefront, publicId, "/reviews", pickedReviews, options);
}

/** `getShopRecording`: where a shop's recording is heard, for ten minutes. An address elsewhere than Storage is a broken
 * answer: the site never sends a visitor anywhere else. */
export async function readRecording(detailsId: string, options: ReadOptions = {}): Promise<Read<string>> {
  if (!isPublicId(detailsId)) return MISSING;
  const storage = storagePrefix(options.env);
  const pick = (answer: unknown) => {
    const link = record(answer);
    return link === null ? null : storedUrl(field(link, "url"), storage);
  };
  return read(RECORDING, detailsId, "", pick, options);
}

/** `recordStorefrontVisit`: one more visit to a shop's page. Whatever becomes of it, nobody is told: a visit that isn't
 * counted changes nothing for the visitor. */
export async function recordVisit(publicId: string, options: ReadOptions = {}): Promise<void> {
  const base = apiUrl(options.env);
  if (base === null || !isPublicId(publicId)) return;
  const visit: Static<typeof StorefrontVisit> = { opened: "page" };
  try {
    const response = await (options.fetch ?? fetch)(`${base}${KINDS.storefront.path(publicId)}/visits`, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify(visit),
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
    });
    await response.body?.cancel();
  } catch {
    // Not counted.
  }
}

/** The request header through which proxy.ts tells the page that its own read got no usable answer, so the
 * page shows "Service indisponible" at once instead of waiting again. proxy.ts removes it from every
 * visitor's request before it sets it. */
export const PROBE_HEADER = "x-monbro-probe";

/** The outcome alone of an address's own read, for proxy.ts: "ok" when its page can show the answer. */
export async function probe(kind: PageKind, id: string, options: ReadOptions = {}): Promise<Read<unknown>["kind"]> {
  return (await open<unknown>(KINDS[kind], id, options)).kind;
}
