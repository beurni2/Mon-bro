// A price as a shop types it: whole francs CFA, from 1 to the contract's most (T32). One check for M08's
// line, M09's answer and a price published for everyone, so each refuses the same amounts in the same words.
import { formatAmount } from "@monbro/domain/format";

import { tp } from "../copy/index.ts";
import { CURRENCY } from "../screens/Offers.tsx";
import { francsOf } from "./offerWords.ts";

/** The most an amount can be (the contract's). */
const MOST_AMOUNT = 1_000_000_000;

/** The amount typed, or why it can't be one. */
export function priceOf(typed: string): { amount: number } | { error: string } {
  const amount = francsOf(typed);
  if (amount === null || amount < 1) return { error: tp("prices.errors.amount", { currency: CURRENCY }) };
  if (amount > MOST_AMOUNT) return { error: tp("prices.errors.most", { amount: formatAmount(MOST_AMOUNT) }) };
  return { amount };
}
