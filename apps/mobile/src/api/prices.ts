// Stage 3, slice 3 (M08, Confirmer mes prix; spec §6; cat §9.2; docs/plans/stage-3-app.md): the active
// branch's price list, every page of it, and the confirmation of the lines a person chose, under one
// key held for every retry of the same send (T54). The branch is in the path (T20); each line is sent
// at the version read, so a price a colleague changed meanwhile is refused alone and shown as it is now.
// No time is ever sent: a price counts from the server's (T1).
// Every line is kept field by field as the app reads it (a whitelist): a field the server adds later
// stays out of the cache, and so off the phone.
import { commandHeaders } from "./commands.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import { soldCard, type OwnAttribute, type OwnImage } from "./products.ts";
import type { Send } from "./session.ts";
import {
  isBranchPriceList,
  isBranchPriceResults,
  type BranchPriceConfirmationBody,
  type BranchPriceListBody,
  type BranchPriceResultsBody,
} from "./shapes.ts";

type LineBody = BranchPriceListBody["items"][number];

/** Why buyers don't see a line's price, as of the answer. */
export type NotShownReason = NonNullable<LineBody["not_current_reason"]>;
/** Why buyers see none of the branch's prices. */
export type HiddenReason = NonNullable<BranchPriceListBody["hidden_reason"]>;
/** What Mon Bro found at the counter, when it withdrew the price. */
export type Withdrawal = NonNullable<LineBody["withdrawal"]>["reason"];

export type OwnPrice = {
  variant: { id: string; title: string; attributes: OwnAttribute[]; image?: OwnImage };
  /** Sent back to confirm the line; 0 until its first price. */
  version: number;
  /** The last the shop said of it, kept once it no longer counts; none until its first price. */
  last?: { availability: "in_stock" | "unavailable"; amount: number; expiresAt: string };
  /** Why buyers didn't see it when the server answered; none while they did. */
  reason?: NotShownReason;
  withdrawn?: Withdrawal;
};

export const ownPrice = (line: LineBody): OwnPrice => {
  const { id, title } = line.variant;
  const { availability, amount_xof, expires_at } = line;
  return {
    variant: { id, title, ...soldCard(line.variant) },
    version: line.version,
    ...(availability === undefined || amount_xof === undefined || expires_at === undefined
      ? {}
      : { last: { availability, amount: amount_xof, expiresAt: expires_at } }),
    ...(line.not_current_reason === undefined ? {} : { reason: line.not_current_reason }),
    ...(line.withdrawal === undefined ? {} : { withdrawn: line.withdrawal.reason }),
  };
};

export type PriceList = {
  items: OwnPrice[];
  /** None of the branch's prices reaches buyers now, and nothing can be confirmed. */
  hidden?: HiddenReason;
  /** The server's time of the answer (T1). */
  serverTime: string;
};

/** The most pages read in one go, as the branch's stock (src/api/catalog.ts). */
const MOST_PAGES = 10;

/** `GET /v1/branches/{id}/prices`: every page, in the server's order (by title). The list's time and
 * whether it reaches buyers are its first page's. */
export const branchPricesQuery = (send: Send, branchId: string) => async (): Promise<Fetched<PriceList>> => {
  const items: OwnPrice[] = [];
  let first: Fetched<BranchPriceListBody> | null = null;
  let cursor: string | undefined;
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const answer: Fetched<BranchPriceListBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/prices",
        params: { branch_id: branchId },
        query: { limit: 100, ...(cursor ? { cursor } : {}) },
      },
      isBranchPriceList,
    );
    // Another branch's list is never shown as this one's (T20).
    if (answer.data.branch.id !== branchId) throw new FailureError({ kind: "unavailable" });
    first ??= answer;
    items.push(...answer.data.items.map(ownPrice));
    cursor = answer.data.next_cursor;
    if (!cursor) break;
  }
  if (first === null) throw new FailureError({ kind: "unavailable" });
  return {
    data: {
      items,
      ...(first.data.hidden_reason === undefined ? {} : { hidden: first.data.hidden_reason }),
      serverTime: first.data.server_time,
    },
    at: first.at,
  };
};

/** The most lines one confirmation sends (the contract's). */
export const MOST_CONFIRMED = 50;

/** What a person says of one line: in stock at an amount, an unchanged one included, or not in stock. */
export type PriceChange = BranchPriceConfirmationBody["prices"][number];

/** A line's answer: said, or refused alone, with the line as it is now unless it left the list. */
export type PriceResult = {
  variantId: string;
  refused?: "version_conflict" | "not_followed" | "not_registered";
  price?: OwnPrice;
};

/** `POST /v1/branches/{id}/prices`, idempotent: the rows' results, in the order sent. */
export const confirmBranchPrices = async (
  send: Send,
  key: string,
  branchId: string,
  prices: readonly PriceChange[],
): Promise<Fetched<{ results: PriceResult[]; serverTime: string }>> => {
  const answer: Fetched<BranchPriceResultsBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/prices",
      params: { branch_id: branchId },
      body: { prices: [...prices] } satisfies BranchPriceConfirmationBody,
      headers: commandHeaders(key),
    },
    isBranchPriceResults,
  );
  return {
    data: {
      results: answer.data.results.map((one) => ({
        variantId: one.variant_id,
        ...(one.outcome === "refused" ? { refused: one.reason } : {}),
        ...(one.price === undefined ? {} : { price: ownPrice(one.price) }),
      })),
      serverTime: answer.data.server_time,
    },
    at: answer.at,
  };
};
