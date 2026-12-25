// The shop's share of an order (the contract's ShopShare; spec §13, §16; T36, T42, T43; FQ125;
// docs/plans/stage-4-payment-reads.md section 3): what the partner holds for the shop, and everything that keeps it from
// being paid out now. It's worked out at each read, from the order, its payment and the journal; nothing releases it by
// hand.

import type postgres from "postgres";
import { sideHolds } from "../side-state.ts";
import type { ServerNow } from "../time/clock.ts";
import { contractInstant, fromMicros, later } from "../time/instants.ts";
import { heldOf } from "./journal.ts";
import { accountReady } from "./payout-accounts.ts";
import { us } from "./reads.ts";

type Tx = postgres.TransactionSql;

const HOUR = 3_600_000;
/** How long a share waits after the handover, for the buyer to say what's wrong, or to contest a decision (FQ125). */
const WAITS_MS = 48 * HOUR;

/** The contract's HoldReason. */
export type HoldReason =
  "dispute" | "partner_difference" | "account_not_verified" | "shop_restricted" | "refund_open" | "payment_reversed";

/** What of an order says where its shop's share is. */
export interface ShareOf {
  readonly order_id: string;
  readonly order_state: "open" | "successful" | "failed" | "cancelled";
  readonly final_price_xof: number | null;
  /** The debit that pays for it. */
  readonly paid_by: string | null;
  readonly merchant_id: string;
  readonly handed_over_us: string | null;
}

/** What the partner holds of the order's money, and how much of it is for its shop, whatever keeps it there. */
export async function heldForShop(tx: Tx, order: Pick<ShareOf, "order_state" | "final_price_xof" | "paid_by">) {
  const priced = order.order_state !== "open" && order.final_price_xof !== null && order.paid_by !== null;
  const held = priced ? await heldOf(tx, order.paid_by) : {};
  return { held, amount: (held.conditional_merchant_payable ?? 0) + (held.merchant_eligible ?? 0) };
}

/** The contract's ShopShare. */
export interface Share {
  readonly amount_xof: number;
  readonly state: "undecided" | "none" | "waiting" | "held" | "payable";
  readonly reasons: readonly HoldReason[];
  readonly payable_from?: string;
}

/** A shop's share of `order`, as of `now`. */
export async function shareOf(tx: Tx, order: ShareOf, now: ServerNow): Promise<Share> {
  if (order.order_state === "open") return { amount_xof: 0, state: "undecided", reasons: [] };
  const { held, amount } = await heldForShop(tx, order);
  if (amount === 0) return { amount_xof: 0, state: "none", reasons: [] };

  const [facts] = await tx<
    (Record<"disputed" | "disagrees" | "owes" | "restricted" | "account_ready", boolean> & {
      readonly decided_us: string | null;
    })[]
  >`
    SELECT EXISTS (SELECT 1 FROM app.branch_case b WHERE b.order_id = ${order.order_id} AND ${sideHolds(tx)}) AS disputed,
           (SELECT ${us(tx, tx`max(b.decided_at)`)} FROM app.branch_case b
            WHERE b.order_id = ${order.order_id} AND b.outcome = 'supplied_as_agreed') AS decided_us,
           EXISTS (SELECT 1 FROM app.payment p
                   WHERE p.order_id = ${order.order_id} AND p.trouble = 'answers_disagree')
             OR EXISTS (SELECT 1 FROM app.debit d JOIN app.refund r ON r.debit_id = d.id
                        WHERE d.order_id = ${order.order_id} AND r.trouble = 'mismatch') AS disagrees,
           EXISTS (SELECT 1 FROM app.debit d JOIN app.journal_entry j ON j.debit_id = d.id
                                             JOIN app.journal_line l ON l.entry_id = j.id
                   WHERE d.order_id = ${order.order_id} AND l.account = 'buyer_refund_payable'
                   HAVING sum(app.journal_change(l.account, l.side, l.amount_xof)) > 0) AS owes,
           NOT EXISTS (SELECT 1 FROM app.verification v
                       WHERE v.merchant_id = ${order.merchant_id} AND v.status = 'approved') AS restricted,
           EXISTS (SELECT 1 FROM app.payout_account a JOIN app.debit d
                     ON d.id = ${order.paid_by} AND (d.provider, d.environment) = (a.provider, a.environment)
                   WHERE a.merchant_id = ${order.merchant_id} AND ${accountReady(tx, now)}) AS account_ready
  `;
  /** What holds this order's share alone. A buyer's dispute does while it isn't decided, or is looked at again (T42). */
  const own: HoldReason[] = [
    ...(facts?.disputed === true ? (["dispute"] as const) : []),
    // Until it's settled who bears what the partner took back (slice 9).
    ...((held.reversals_to_allocate ?? 0) > 0 ? (["payment_reversed"] as const) : []),
    ...(facts?.disagrees === true ? (["partner_difference"] as const) : []),
    ...(facts?.owes === true ? (["refund_open"] as const) : []),
  ];
  const handedOver = fromMicros(order.handed_over_us);
  // From the pickup, or from the day a dispute was found supplied as agreed when it's later (FQ125, FQ128).
  const decided = fromMicros(facts?.decided_us ?? null) ?? 0n;
  const waitsUntil = handedOver === null ? null : later(decided > handedOver ? decided : handedOver, WAITS_MS);
  const waits = waitsUntil === null || now.epochMicroseconds < waitsUntil;
  if (own.length === 0 && waits)
    return {
      amount_xof: amount,
      state: "waiting",
      reasons: [],
      ...(waitsUntil === null ? {} : { payable_from: contractInstant(waitsUntil) }),
    };
  // What holds every sale of the shop counts once this one's own time has come. An account is the partner's that holds
  // the money: another's word on it, a simulated one's above all, is worth nothing here (T44).
  const shops: HoldReason[] = waits
    ? []
    : [
        ...(facts?.account_ready === true ? [] : (["account_not_verified"] as const)),
        ...(facts?.restricted === true ? (["shop_restricted"] as const) : []),
      ];
  const reasons = [...own, ...shops];
  return { amount_xof: amount, state: reasons.length === 0 ? "payable" : "held", reasons };
}
