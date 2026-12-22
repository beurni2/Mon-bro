// Slice 8b (M16, M17; docs/plans/stage-2-app-counter.md): the counter, for the branch's staff holding
// `confirm_pickups` (spec §14, §18; T20).
// - M16, the board: every page of the branch's purchases (`listBranchPurchases`), each kept by its
//   card's own fields (`shopPurchase`) so the counter reads them offline with the time of their last
//   refresh (T52): the reference, the state, the product's title, the attributes its card names and its
//   condition (the api lane's PR #198), the quantity, the amount to collect, whether a case holds it,
//   the deadline and when it was handed over. Never a code, a buyer's name or phone (T13; FQ48): the
//   answer carries none, and nothing else is kept, the product's photo included.
// - The counter's search: the branch's purchase with the reference the buyer shows (spec §14: looked up
//   without the secret), in memory only.
// - M17: one purchase read at the counter (`getBranchPurchase`), in memory only, read before any action
//   is shown and again after an attempt that had no answer (spec §14); and the handover
//   (`redeemPurchase`), under one key for every retry of the same handover (T54), which answers the
//   purchase with its immutable receipt. The code the buyer presents goes in its body and nowhere else:
//   never in a key, a query, a log or the cache (T13).
import { commandHeaders } from "./commands.ts";
import { ownCard, type OwnAttribute } from "./products.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isBranchPurchase,
  isBranchPurchasePage,
  type BranchPurchaseBody,
  type BranchPurchasePageBody,
  type RedemptionBody,
} from "./shapes.ts";

export type PurchaseState = BranchPurchaseBody["state"];

/** One of the branch's purchases as the phone keeps it for M16's board: its card's fields, nothing
 * else. */
export type ShopPurchase = {
  id: string;
  /** The reference the buyer shows at the counter beside the code; never a secret (FQ48). */
  reference: string;
  state: PurchaseState;
  title: string;
  /** What the variant's card names (« Taille M », « coton ») and its condition, as reserved (T72). */
  attributes: OwnAttribute[];
  condition: "new" | "used";
  quantity: number;
  /** What the counter collects now: 0 once handed over or ended. */
  amountDue: number;
  /** A support case holds it (spec §14, §17): not handed over until the case resolves. */
  onHold: boolean;
  deadline: string;
  handedOverAt: string | null;
};

/** The branch's purchases, with the server's time of the answer (T1). */
export type ShopPurchases = { items: ShopPurchase[]; serverTime: string };

type SummaryBody = BranchPurchasePageBody["items"][number];

/** The fields kept, by name (T9's whitelist, on this side). */
export const shopPurchase = (body: SummaryBody): ShopPurchase => ({
  id: body.id,
  reference: body.reference,
  state: body.state,
  title: body.title,
  attributes: ownCard(body.product.variant).attributes,
  condition: body.product.condition,
  quantity: body.quantity,
  amountDue: body.amount_due_xof,
  onHold: body.on_hold,
  deadline: body.deadline,
  handedOverAt: body.handed_over_at ?? null,
});

/** The most pages read in one go, 100 each: a pilot branch has far fewer purchases. */
const MOST_PAGES = 10;

/** `GET /v1/branches/{branch_id}/purchases` (M16): every page of the branch's purchases, in the
 * server's order (ready first, the nearest deadline first; then the others, the newest first), for
 * staff holding `confirm_pickups` (FORBIDDEN otherwise, T20). Each is kept once, where it first came. */
export const branchPurchasesQuery = (send: Send, branchId: string) => async (): Promise<Fetched<ShopPurchases>> => {
  const items: ShopPurchase[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  let at: string | null = null;
  let serverTime = "";
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const answer: Fetched<BranchPurchasePageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/purchases",
        params: { branch_id: branchId },
        query: { limit: 100, ...(cursor ? { cursor } : {}) },
      },
      isBranchPurchasePage,
    );
    at ??= answer.at;
    // The last page's time: the screen moves it on from when the whole list came (T1).
    serverTime = answer.data.server_time;
    for (const one of answer.data.items) {
      if (seen.has(one.id)) continue;
      seen.add(one.id);
      items.push(shopPurchase(one));
    }
    cursor = answer.data.next_cursor;
    if (!cursor) break;
  }
  return { data: { items, serverTime }, at };
};

/** A reference as the buyer shows it, in the contract's form (« R3K8-4TXD »): letters in capitals,
 * spaces dropped, the dash put back between the two halves; null for anything else. */
export function referenceOf(typed: string): string | null {
  const plain = typed.toUpperCase().replace(/[\s-]/g, "");
  if (!/^[A-Z0-9]{8}$/.test(plain)) return null;
  return `${plain.slice(0, 4)}-${plain.slice(4)}`;
}

/** `GET /v1/branches/{branch_id}/purchases?reference=` (the counter's search): the branch's purchase
 * with that reference, or null. Another branch's reference lists nothing (T7). */
export const purchaseByReferenceQuery =
  (send: Send, branchId: string, reference: string) => async (): Promise<Fetched<ShopPurchase | null>> => {
    const answer = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/purchases",
        params: { branch_id: branchId },
        query: { reference, limit: 1 },
      },
      isBranchPurchasePage,
    );
    const one = answer.data.items.find((each) => each.reference === reference);
    // The page's own server time (always there, unlike the header's): the card found is placed by it.
    return { data: one ? shopPurchase(one) : null, at: answer.data.server_time };
  };

/** The handover's receipt, as M17 shows it (spec §14): money at the counter apart from money through
 * the partner, when, and the shop's own receipt number. */
export type CounterReceipt = {
  paidAtCounter: number;
  paidOnline: number;
  handedOverAt: string;
  counterReceiptReference: string | null;
};

/** One purchase at the counter (M17): what to hand over and collect, its state now, its receipt once
 * handed over and the role that confirmed it. Memory only. */
export type CounterPurchase = {
  id: string;
  reference: string;
  state: PurchaseState;
  branch: { id: string; name: string; zone: string };
  title: string;
  attributes: OwnAttribute[];
  condition: "new" | "used";
  quantity: number;
  amountDue: number;
  onHold: boolean;
  reservationId: string;
  deadline: string;
  receipt: CounterReceipt | null;
  handedOverBy: "owner" | "cashier" | null;
  serverTime: string;
};

const counterPurchase = (body: BranchPurchaseBody): CounterPurchase => ({
  id: body.id,
  reference: body.reference,
  state: body.state,
  branch: { id: body.branch.id, name: body.branch.name, zone: body.branch.zone.name },
  title: body.product.variant.title,
  attributes: ownCard(body.product.variant).attributes,
  condition: body.product.condition,
  quantity: body.quantity,
  amountDue: body.amount_due_xof,
  onHold: body.on_hold,
  reservationId: body.reservation_id,
  deadline: body.deadline,
  receipt: body.receipt
    ? {
        paidAtCounter: body.receipt.paid_at_counter_xof,
        paidOnline: body.receipt.paid_online_xof,
        handedOverAt: body.receipt.handed_over_at,
        counterReceiptReference: body.receipt.counter_receipt_reference ?? null,
      }
    : null,
  handedOverBy: body.handed_over_by ?? null,
  serverTime: body.server_time,
});

/** An answer about another purchase or another branch is no answer (T7, T20). */
function checked(body: BranchPurchaseBody, branchId: string, purchaseId: string): CounterPurchase {
  if (body.id !== purchaseId || body.branch.id !== branchId) throw new FailureError({ kind: "unavailable" });
  return counterPurchase(body);
}

/** `GET /v1/branches/{branch_id}/purchases/{id}` (M17): the purchase now. Another branch's answers
 * NOT_FOUND (T7); staff without `confirm_pickups`, FORBIDDEN (T20). */
export const branchPurchaseQuery =
  (send: Send, branchId: string, purchaseId: string) => async (): Promise<Fetched<CounterPurchase>> => {
    const answer = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/purchases/{purchase_id}",
        params: { branch_id: branchId, purchase_id: purchaseId },
      },
      isBranchPurchase,
    );
    return { data: checked(answer.data, branchId, purchaseId), at: answer.at };
  };

/** What « Confirmer la remise » sends: the code the buyer presents, the amount the cashier confirmed,
 * and the shop's receipt number when money is due. */
export type Handover = { code: string; expectedBalance: number; counterReceiptReference: string | null };

/** `POST /v1/purchases/{id}/redeem` (M17; spec §14): the handover, under `key` for every retry of the
 * same one (T54); its answer is the purchase handed over, with its receipt. Its refusals: the code
 * (PICKUP_CODE_REFUSED, the same for every cause, T25), the amount (BALANCE_CHANGED), a case
 * (PURCHASE_ON_HOLD), a state that moved on (STATE_CONFLICT), too many tries (RATE_LIMITED). */
export async function redeemPurchase(
  send: Send,
  key: string,
  branchId: string,
  purchaseId: string,
  handover: Handover,
): Promise<CounterPurchase> {
  const body: RedemptionBody = {
    branch_id: branchId,
    code: handover.code,
    expected_balance_xof: handover.expectedBalance,
    ...(handover.counterReceiptReference !== null
      ? { counter_receipt_reference: handover.counterReceiptReference }
      : {}),
  };
  const answer = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/purchases/{purchase_id}/redeem",
      params: { purchase_id: purchaseId },
      headers: commandHeaders(key),
      body,
    },
    isBranchPurchase,
  );
  return checked(answer.data, branchId, purchaseId);
}
