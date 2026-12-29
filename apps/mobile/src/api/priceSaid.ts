// What a shop last said of one product's price, as its price list (M08, src/api/prices.ts) and Mes produits (M07,
// src/api/products.ts) both read it: field by field (a whitelist), so what the server adds later stays off the phone.
import type { BranchPriceListBody } from "./shapes.ts";

type Said = Omit<BranchPriceListBody["items"][number], "variant">;

/** Why buyers don't see a line's price, as of the answer. */
export type NotShownReason = NonNullable<Said["not_current_reason"]>;
/** Why buyers see none of the branch's prices. */
export type HiddenReason = NonNullable<BranchPriceListBody["hidden_reason"]>;
/** What Mon Bro found at the counter, when it withdrew the price. */
export type Withdrawal = NonNullable<Said["withdrawal"]>["reason"];

export type PriceSaid = {
  /** Sent back to confirm the line; 0 until its first price. */
  version: number;
  /** The last the shop said of it, kept once it no longer counts; none until its first price. */
  last?: { availability: "in_stock" | "unavailable"; amount: number; expiresAt: string };
  /** Why buyers didn't see it when the server answered; none while they did. */
  reason?: NotShownReason;
  withdrawn?: Withdrawal;
};

export function priceSaid(line: Said): PriceSaid {
  const { availability, amount_xof, expires_at } = line;
  return {
    version: line.version,
    ...(availability === undefined || amount_xof === undefined || expires_at === undefined
      ? {}
      : { last: { availability, amount: amount_xof, expiresAt: expires_at } }),
    ...(line.not_current_reason === undefined ? {} : { reason: line.not_current_reason }),
    ...(line.withdrawal === undefined ? {} : { withdrawn: line.withdrawal.reason }),
  };
}
