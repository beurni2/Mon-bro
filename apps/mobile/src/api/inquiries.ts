// « Demander le prix » for its buyer (Stage 3, slice 5; B11 / Aucun prix, B12, B08 / Prix demandés; spec §6;
// ai §8.2; docs/plans/stage-3-ask-price.md): how many shops a request would reach, asking them, and the
// answers given to this buyer alone. A private answer is its own type, never a day's price (T11, A07), and
// nothing here is ever kept on the phone (src/api/keys.ts). A field the server adds later stays out of the
// app (T9): what's kept is listed here.
import { commandHeaders } from "./commands.ts";
import { dayPrice, type DayPrice } from "./daily.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import { buyerVariant, type BuyerEntry } from "./requests.ts";
import type { Send } from "./session.ts";
import {
  isPriceInquiry,
  isPriceInquiryCount,
  isPriceInquiryPage,
  type PriceInquiryBody,
  type PriceInquiryCountBody,
  type PriceInquiryPageBody,
} from "./shapes.ts";

export type Asked = {
  id: string;
  entry: BuyerEntry;
  state: PriceInquiryBody["state"];
  /** Until then the shops may answer. */
  expiresAt: string;
  /** Whether a shop answered, though its answer may have ended since. */
  answered: boolean;
  /** The zones asked in. */
  zones: { id: string; name: string }[];
  /** Shops of those zones with a public price, and until when that count is known: the soonest end among
   * their prices (T2), null with none. */
  shops: number;
  shopsUntil: string | null;
};

/** In the list: how many private answers hold, and until when, as for the shops. */
export type AskedSummary = Asked & { answers: number; answersUntil: string | null };
export type AskedList = { items: AskedSummary[]; serverTime: string };
/** The last request for one pack (B11). */
export type AskedOfPack = { asked: AskedSummary | null; serverTime: string };

/** A shop's answer to this buyer, and to nobody else (T11). */
export type PrivateAnswer = {
  id: string;
  /** What reserving at it names (T27): the shop answering again makes a new one. */
  version: number;
  /** `publicId`: its public page's; null for a branch that has none yet. */
  shop: { publicId: string | null; name: string; zone: string };
  amount: number;
  answeredAt: string;
  /** Its last instant: from then on it no longer holds, whatever was read (T2). */
  expiresAt: string;
  /** Whether the server says one can be reserved at it now (FQ111). */
  reservable: boolean;
};

export type AskedDetail = Asked & {
  answers: PrivateAnswer[];
  /** The lowest price a shop published for everyone, once one did. */
  lowest: DayPrice | null;
  serverTime: string;
};

const asked = (body: PriceInquiryBody | PriceInquiryPageBody["items"][number]): Asked => ({
  id: body.id,
  entry: buyerVariant(body.variant),
  state: body.state,
  expiresAt: body.expires_at,
  answered: body.answered,
  zones: body.zones.map((zone) => ({ id: zone.id, name: zone.name })),
  shops: body.shops,
  shopsUntil: body.counted_until ?? null,
});

const askedDetail = (body: PriceInquiryBody): AskedDetail => ({
  ...asked(body),
  answers: body.answers.map((one) => ({
    id: one.id,
    version: one.version,
    shop: { publicId: one.shop.public_id ?? null, name: one.shop.name, zone: one.shop.zone.name },
    amount: one.amount_xof,
    answeredAt: one.answered_at,
    expiresAt: one.expires_at,
    reservable: one.reservable,
  })),
  lowest: body.lowest ? dayPrice(body.lowest) : null,
  serverTime: body.server_time,
});

const soonest = (ends: readonly string[]) => [...ends].sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;

const askedSummary = (body: PriceInquiryPageBody["items"][number]): AskedSummary => ({
  ...asked(body),
  answers: body.answers,
  answersUntil: body.answers_until ?? null,
});

/** One with its answers as the list says it. */
export const summaryOf = (one: AskedDetail): AskedSummary => ({
  id: one.id,
  entry: one.entry,
  state: one.state,
  expiresAt: one.expiresAt,
  answered: one.answered,
  zones: one.zones,
  shops: one.shops,
  answers: one.answers.length,
  answersUntil: soonest(one.answers.map((answer) => answer.expiresAt)),
  shopsUntil: one.shopsUntil,
});

/** `POST /v1/price-inquiry-counts`: how many shops would read the request in those zones; a read, sent as a
 * `POST` so the zones stay out of addresses and logs. */
export const askedShopsQuery =
  (send: Send, variantId: string, zones: string) => async (): Promise<Fetched<{ shops: number }>> => {
    const { data, at }: Fetched<PriceInquiryCountBody> = await fetched(
      send,
      {
        method: "POST",
        path: "/v1/price-inquiry-counts",
        body: { variant_id: variantId, zone_ids: zones.split(",") },
      },
      isPriceInquiryCount,
    );
    return { data: { shops: data.shops }, at };
  };

/** `POST /v1/price-inquiries`: asks the shops of those zones, under one key for every retry (T54). Asked
 * again while it's open, the same request answers, the zones added to it (A07). */
export async function askPrice(
  send: Send,
  key: string,
  variantId: string,
  zones: string,
): Promise<Fetched<AskedDetail>> {
  const { data, at }: Fetched<PriceInquiryBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/price-inquiries",
      headers: commandHeaders(key),
      body: { variant_id: variantId, zone_ids: zones.split(",") },
    },
    isPriceInquiry,
  );
  // Another pack's request is never shown as this one's (T64).
  if (data.variant.id !== variantId) throw new FailureError({ kind: "unavailable" });
  return { data: askedDetail(data), at };
}

const page = (send: Send, query: Record<string, string | number>): Promise<Fetched<PriceInquiryPageBody>> =>
  fetched(send, { method: "GET", path: "/v1/me/price-inquiries", query }, isPriceInquiryPage);

/** Whether the buyer asked for any, and how many private answers hold, until when (Recherches' line, Accueil's). */
export type AskedCount = { any: boolean; answers: number; answersUntil: string | null; serverTime: string };
export const askedCountQuery = (send: Send) => async (): Promise<Fetched<AskedCount>> => {
  const { data, at } = await page(send, { limit: 1 });
  const { items, answers, answers_until: until, server_time: serverTime } = data;
  return { data: { any: items.length > 0, answers, answersUntil: until ?? null, serverTime }, at };
};

/** The buyer's last request for one pack; null without one (B11). */
export const askedPackQuery = (send: Send, variantId: string) => async (): Promise<Fetched<AskedOfPack>> => {
  const { data, at } = await page(send, { variant_id: variantId, limit: 1 });
  const [one] = data.items.filter((item) => item.variant.id === variantId);
  return {
    data: { asked: one ? askedSummary(one) : null, serverTime: data.server_time },
    at,
  };
};

/** The most pages read in one go: one request a pack, of the few dozen followed. */
const MOST_PAGES = 5;

/** `GET /v1/me/price-inquiries`: the last request for each pack, the last asked first. */
export const askedListQuery = (send: Send) => async (): Promise<Fetched<AskedList>> => {
  const items = new Map<string, AskedSummary>();
  let last: Fetched<PriceInquiryPageBody> | null = null;
  let cursor: string | undefined;
  for (let read = 0; read < MOST_PAGES; read += 1) {
    last = await page(send, { limit: 100, ...(cursor ? { cursor } : {}) });
    for (const one of last.data.items) if (!items.has(one.variant.id)) items.set(one.variant.id, askedSummary(one));
    cursor = last.data.next_cursor;
    if (!cursor) break;
  }
  if (last === null) throw new FailureError({ kind: "unavailable" });
  return { data: { items: [...items.values()], serverTime: last.data.server_time }, at: last.at };
};

/** `GET /v1/price-inquiries/{inquiry_id}`: one with its private answers; null for another buyer's or none,
 * alike (T7). */
export const askedQuery = (send: Send, inquiryId: string) => async (): Promise<Fetched<AskedDetail | null>> => {
  try {
    const { data, at }: Fetched<PriceInquiryBody> = await fetched(
      send,
      { method: "GET", path: "/v1/price-inquiries/{inquiry_id}", params: { inquiry_id: inquiryId } },
      isPriceInquiry,
    );
    if (data.id !== inquiryId) throw new FailureError({ kind: "unavailable" });
    return { data: askedDetail(data), at };
  } catch (error) {
    if (error instanceof FailureError && error.failure.kind === "missing") return { data: null, at: null };
    throw error;
  }
};
