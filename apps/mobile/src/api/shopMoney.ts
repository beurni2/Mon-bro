// A branch's money at the payment partner (Stage 4, slice 4; M18; spec §16, §18; T7, T9, T20, T34, T38, T42, T44;
// docs/plans/stage-4-app-shop-money.md), for its owner and its finance role. The app reads it, and moves none (T43):
// each sum is the server's, and none is worked out here.
// It stays in memory (T14, T52): neither key is one of PERSISTED's shapes (src/api/keys.ts), and both go with the
// right to read them (src/api/cache.ts `NEEDS`). A field the server adds later stays out of the app (T9).
import { fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  HOLD_REASONS,
  isBranchBlockedSalePage,
  isBranchFinances,
  isBranchPayoutPage,
  piecesOf,
  WIDE_HOLDS,
  type BranchBlockedSalePageBody,
  type BranchFinancesBody,
  type BranchPayoutPageBody,
} from "./shapes.ts";

/** Null for one a later version adds. */
export type HoldReason = (typeof HOLD_REASONS)[number] | null;
export type WideHold = (typeof WIDE_HOLDS)[number] | null;

export type ShopSums = {
  /** The simulated partner's money: said wherever it shows (T44). */
  simulated: boolean;
  /** The shop's share the partner still holds, and what it's made of. */
  atPartner: number;
  ready: number;
  onItsWay: number;
  waiting: number;
  blocked: number;
  /** What blocks every sale at once. */
  wide: WideHold[];
  /** What the partner confirmed it paid the shop (T34). */
  paidOut: number;
  /** Not the shop's yet, and never the shop's. */
  undecided: number;
  toGiveBack: number;
  /** What the shop owes the partner: it was already paid, so it's in none of the others, and never taken out of them
   * (FQ128). Each debt has the reference to give with that money. */
  toReturn: number;
  debts: Debt[];
};
/** `reference`: the debt's own; `sale`: the sale's; `left`: what the shop still has to give back of it. */
export type Debt = { reference: string; sale: string; left: number };

export type Payout = { id: string; amount: number; paidAt: string };
export type ShopMoney = { sums: ShopSums; payouts: Payout[]; serverTime: string };

export type BlockedSale = {
  id: string;
  reference: string;
  title: string;
  /** How many pieces the amount is for. */
  quantity: number;
  amount: number;
  collectedAt: string | null;
  reasons: HoldReason[];
  /** The shop's case about it, given to an owner or a manager alone. */
  caseId: string | null;
};
export type BlockedMoney = { sums: ShopSums; sales: BlockedSale[]; serverTime: string };

const known = <T extends string>(all: readonly T[], said: string): T | null => all.find((one) => one === said) ?? null;

/** One simulated line is enough for the page to say so (T44). */
const sumsOf = (body: BranchFinancesBody, lines: readonly { simulated: boolean }[]): ShopSums => ({
  simulated: body.simulated || lines.some((one) => one.simulated),
  atPartner: body.at_partner_xof,
  ready: body.ready_xof,
  onItsWay: body.on_its_way_xof,
  waiting: body.waiting_xof,
  blocked: body.blocked_xof,
  wide: body.blocked_for_all.map((one) => known(WIDE_HOLDS, one)),
  paidOut: body.paid_out_xof,
  undecided: body.undecided_xof,
  toGiveBack: body.to_give_back_xof,
  toReturn: body.to_return_xof,
  debts: body.debts.map((one) => ({
    reference: one.reference,
    sale: one.sale_reference,
    left: one.left_xof,
  })),
});

const finances = (send: Send, branchId: string) =>
  fetched(
    send,
    { method: "GET", path: "/v1/branches/{branch_id}/finances", params: { branch_id: branchId } },
    isBranchFinances,
  );

/** Fifty pages of a hundred: more than thirteen years of one payout a day. Past that the read fails, rather than show part of
 * the money as if it were all of it. */
const MOST_PAGES = 50;

async function every<T, Page extends { items: T[]; next_cursor?: string | undefined }>(
  page: (cursor: string | undefined) => Promise<Fetched<Page>>,
  idOf: (one: T) => string,
): Promise<T[]> {
  const items = new Map<string, T>();
  let cursor: string | undefined;
  for (let read = 0; read < MOST_PAGES; read += 1) {
    const { data } = await page(cursor);
    for (const one of data.items) if (!items.has(idOf(one))) items.set(idOf(one), one);
    cursor = data.next_cursor;
    if (!cursor) return [...items.values()];
  }
  throw new Error("more pages than a branch's money can have");
}

/** « Argent de la boutique »: the sums and the payouts « Montant réglé » is made of, read together. */
export const shopMoneyQuery = (send: Send, branchId: string) => async (): Promise<Fetched<ShopMoney>> => {
  const [sums, payouts] = await Promise.all([
    finances(send, branchId),
    every<BranchPayoutPageBody["items"][number], BranchPayoutPageBody>(
      (cursor) =>
        fetched(
          send,
          {
            method: "GET",
            path: "/v1/branches/{branch_id}/payouts",
            params: { branch_id: branchId },
            query: { state: ["paid"], limit: 100, ...(cursor ? { cursor } : {}) },
          },
          isBranchPayoutPage,
        ),
      (one) => one.id,
    ),
  ]);
  return {
    data: {
      sums: sumsOf(sums.data, payouts),
      // Only what the partner says it paid, whatever else is answered (T34).
      payouts: payouts.flatMap((one) =>
        one.state === "paid" && one.paid_at !== undefined
          ? [{ id: one.id, amount: one.amount_xof, paidAt: one.paid_at }]
          : [],
      ),
      serverTime: sums.data.server_time,
    },
    at: sums.at,
  };
};

/** « Bloqué »: their sum and each blocked sale, read together. */
export const blockedMoneyQuery = (send: Send, branchId: string) => async (): Promise<Fetched<BlockedMoney>> => {
  const [sums, sales] = await Promise.all([
    finances(send, branchId),
    every<BranchBlockedSalePageBody["items"][number], BranchBlockedSalePageBody>(
      (cursor) =>
        fetched(
          send,
          {
            method: "GET",
            path: "/v1/branches/{branch_id}/blocked-sales",
            params: { branch_id: branchId },
            query: { limit: 100, ...(cursor ? { cursor } : {}) },
          },
          isBranchBlockedSalePage,
        ),
      (one) => one.sale_id,
    ),
  ]);
  return {
    data: {
      sums: sumsOf(sums.data, sales),
      sales: sales.map((one) => ({
        id: one.sale_id,
        reference: one.reference,
        title: one.product_title,
        quantity: piecesOf(one),
        amount: one.amount_xof,
        collectedAt: one.collected_at ?? null,
        reasons: one.reasons.map((reason) => known(HOLD_REASONS, reason)),
        caseId: one.case_id ?? null,
      })),
      serverTime: sums.data.server_time,
    },
    at: sums.at,
  };
};
