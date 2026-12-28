// The journal's rules (T38, T40; spec §16; docs/plans/stage-4-api.md section 4): which accounts each
// thing that happens to money moves, and by how much. Pure: what a debit's lines say it holds, and
// what happened, in; the new entry's lines, balanced, out. The database writes them, and refuses an
// entry that doesn't balance or a second one for the same event.
//
// The journal mirrors the money the partner holds, never the money paid at the counter (T40), so
// every entry says where a franc held there now belongs. Each line names one debit of the partner's
// (a buyer's payment, or a second one it took by mistake), and a rule reads that debit's own lines
// alone: another buyer's money can't be taken for it.

/**
 * Whose the partner's money is, as our journal says it. The amounts are francs of principal, apart
 * from the fees' own accounts (T38).
 */
export type Account =
  /** What the partner holds for Mon Bro's buyers and shops, by its own word. */
  | "partner_clearing"
  /** Paid, before there's a final price: nobody's yet. */
  | "customer_funds_pending"
  /** Owed back to the buyer, sent or not. */
  | "buyer_refund_payable"
  /** The shop's share, until the handover and FQ125's time after it. */
  | "conditional_merchant_payable"
  /** The shop's share, ready to pay out. */
  | "merchant_eligible"
  /** What the shop owes: a share already paid out that has to come back (FQ128). */
  | "merchant_receivable"
  /** Money in that no order explains, or money out: below zero, it's money out. */
  | "unexplained_funds"
  /** Taken back by the partner, and nobody bears it yet (spec §17). */
  | "reversals_to_allocate"
  /** Lost, by an approved correction (FQ127): taken back by the partner, or out of it by its mistake. */
  | "losses_allocated"
  /** What Mon Bro itself put at the partner, for the losses and the partner's fees that it bears (FQ128). */
  | "own_funds"
  | "buyer_fees"
  | "merchant_fees"
  | "partner_fees";

export type Side = "debit" | "credit";

export interface Line {
  readonly account: Account;
  readonly side: Side;
  /** Whole francs, above zero. */
  readonly amount: number;
}

/** The side each account grows on. */
const GROWS: Readonly<Record<Account, Side>> = {
  partner_clearing: "debit",
  customer_funds_pending: "credit",
  buyer_refund_payable: "credit",
  conditional_merchant_payable: "credit",
  merchant_eligible: "credit",
  merchant_receivable: "debit",
  unexplained_funds: "credit",
  reversals_to_allocate: "debit",
  losses_allocated: "debit",
  own_funds: "credit",
  buyer_fees: "credit",
  merchant_fees: "credit",
  partner_fees: "debit",
};

export const ACCOUNTS = Object.keys(GROWS) as readonly Account[];

/** What each account holds, on the side it grows on. An account left out holds nothing. */
export type Balances = Readonly<Partial<Record<Account, number>>>;

/**
 * What happened to one debit's money. Amounts are given only where the partner's evidence or the
 * order's terms say them; the others are worked out from what the debit holds, so none is typed
 * (T43).
 */
export type MoneyEvent =
  /** The partner confirms a payment as it was asked. */
  | { readonly kind: "payment_confirmed"; readonly principal: number; readonly buyerFees: number }
  /** The partner took money we can't match: another amount, or a debit nobody asked for (F13). */
  | { readonly kind: "payment_unexplained"; readonly taken: number }
  /**
   * Someone looked into it: it's its order's payment after all, for `principal`, which is never more
   * than the order asked for now. Anything above that and the fees goes back to the buyer (spec §13).
   */
  | { readonly kind: "unexplained_matched"; readonly principal: number; readonly buyerFees: number }
  /** Someone looked into it: it goes back to the buyer. */
  | { readonly kind: "unexplained_owed_back" }
  /** The order has its final price: the shop's share, and the difference owed back (T39). */
  | { readonly kind: "order_succeeded"; readonly finalPrice: number }
  /** The order failed or was cancelled before its final price, or this debit has none to serve (T35). */
  | { readonly kind: "pending_owed_back" }
  /** The shop can't supply, or a dispute is upheld, while the partner still holds the share. */
  | { readonly kind: "share_owed_back" }
  /** Handed over, FQ125's time passed, and nothing blocks it (T42). */
  | { readonly kind: "share_payable" }
  /** The partner confirms a refund. */
  | { readonly kind: "refund_confirmed"; readonly amount: number }
  /** The partner confirms the payout with this share in it: `amount` sent, and its fees, the whole share. */
  | { readonly kind: "payout_confirmed"; readonly amount: number; readonly merchantFees: number }
  /**
   * A dispute is upheld once the share was paid out: the shop now owes what it `kept` (FQ128), its
   * share as paid out, fees included, less what it already gave back.
   */
  | { readonly kind: "paid_share_owed_back"; readonly kept: number }
  /** The partner confirms that money of the shop's debt came back. */
  | { readonly kind: "debt_returned"; readonly amount: number }
  /** The partner took the payment back, whole or in part (spec §17; F10). */
  | { readonly kind: "payment_taken_back"; readonly amount: number }
  /**
   * What was taken back comes out of what the debit still holds: the buyer's part first, but not
   * `refundsSent`, what's owed back, already on its way and not confirmed yet; then the shop's
   * share, unless it handed the goods over (spec §17).
   */
  | { readonly kind: "taken_back_covered"; readonly refundsSent: number; readonly handedOver: boolean }
  /**
   * An approved correction: the shop bears what's left (FQ127), out of its share while the partner
   * holds it, else as a debt, and never for more than it `kept` (as above, zero before the payout).
   * The rest waits for another correction. Refused, like the loss below, while the debit holds
   * anything of its buyer's: that's covered first, and a refund on its way waited for.
   */
  | { readonly kind: "taken_back_borne_by_shop"; readonly kept: number }
  /** An approved correction: what's left is lost. */
  | { readonly kind: "taken_back_lost" }
  /** The partner's own fee, on its statement. */
  | { readonly kind: "partner_fee"; readonly amount: number }
  /** Money out of the partner's account that nothing explains, on its statement. */
  | { readonly kind: "money_out_unexplained"; readonly amount: number }
  /**
   * An approved correction: money out of the partner's account that nobody can be made to bear is lost (FQ127). When a
   * buyer had it, by a refund that left twice or for too much, it's on their debit, and counts as given back to them: what
   * they're owed later is less by as much (T39).
   */
  | { readonly kind: "money_out_lost"; readonly amount: number }
  /**
   * An approved correction: money that came in and that Mon Bro itself put there, so that no buyer's nor shop's pays for
   * what it bears (FQ128). It's no payment's, so it's posted outside any debit.
   */
  | { readonly kind: "own_money_in"; readonly amount: number };

function francs(value: number, name: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`money: ${name} must be a whole, non-negative number of francs`);
  }
  return value;
}

function positive(value: number, name: string): number {
  if (francs(value, name) === 0) throw new RangeError(`money: ${name} must be above zero`);
  return value;
}

/** The entry that moves each amount out of the accounts of `debits` into those of `credits`. */
function entry(debits: Balances, credits: Balances): readonly Line[] {
  const lines = (amounts: Balances, side: Side): Line[] =>
    ACCOUNTS.flatMap((account) => {
      const amount = amounts[account] ?? 0;
      return amount === 0 ? [] : [{ account, side, amount }];
    });
  return [...lines(debits, "debit"), ...lines(credits, "credit")];
}

/**
 * What the lines leave on each account they touch, zero included. The sum of a debit's lines is what
 * `posting` reads; the sum of all of them is what the partner's statement is compared with (T40).
 */
export function balances(lines: Iterable<Line>): Balances {
  const held: Partial<Record<Account, number>> = {};
  for (const { account, side, amount } of lines) {
    positive(amount, "a line's amount");
    const now = (held[account] ?? 0) + (side === GROWS[account] ? amount : -amount);
    if (!Number.isSafeInteger(now)) throw new RangeError("money: an account's sum is too large to be exact");
    held[account] = now;
  }
  return held;
}

/**
 * The lines of the entry that `event` posts, for a debit whose lines so far leave `held` (none yet:
 * `{}`). Debits first, zero amounts left out, always balanced.
 *
 * It refuses (RangeError) what the debit can't have: a refund confirmed for more than is owed back,
 * a share paid out that isn't ready. The caller checks first, and opens a difference with the
 * partner instead of forcing an entry (T40, F13). It can't see a payout or a refund on its way, nor
 * that what the partner took back isn't clear: the caller waits for the partner's word before
 * anything else (ADR-077; spec §17).
 */
export function posting(held: Balances, event: MoneyEvent): readonly Line[] {
  const has = (account: Exclude<Account, "unexplained_funds">): number =>
    francs(held[account] ?? 0, `what ${account} holds`);
  const pending = has("customer_funds_pending");
  const refundPayable = has("buyer_refund_payable");
  const conditional = has("conditional_merchant_payable");
  const eligible = has("merchant_eligible");
  const receivable = has("merchant_receivable");
  const takenBack = has("reversals_to_allocate");
  const share = conditional + eligible;
  const unexplained = held.unexplained_funds ?? 0;
  if (!Number.isSafeInteger(unexplained)) throw new RangeError("money: unexplained_funds must be whole francs");
  /**
   * Money that's the buyer's again. What the partner already gave them, by taking the payment back or
   * by mistake, comes off first, waiting or written off as lost, so nothing is owed to them twice (T39).
   */
  const back = (amount: number): Balances => {
    const waiting = Math.min(amount, takenBack);
    const lost = Math.min(amount - waiting, has("losses_allocated"));
    return { reversals_to_allocate: waiting, losses_allocated: lost, buyer_refund_payable: amount - waiting - lost };
  };
  /** What was taken back and that someone has to bear, once nothing of the buyer's can cover it. */
  const toBear = (): number => {
    if (Math.max(unexplained, 0) + pending + refundPayable > 0) {
      throw new RangeError("money: the debit still holds money of its buyer's, which covers it first");
    }
    return positive(takenBack, "what was taken back");
  };

  switch (event.kind) {
    case "payment_confirmed": {
      firstOf(held);
      const principal = positive(event.principal, "a payment's principal");
      const fees = francs(event.buyerFees, "the buyer's fees");
      return entry({ partner_clearing: principal + fees }, { customer_funds_pending: principal, buyer_fees: fees });
    }
    case "payment_unexplained": {
      firstOf(held);
      const taken = positive(event.taken, "what the partner took");
      return entry({ partner_clearing: taken }, { unexplained_funds: taken });
    }
    case "unexplained_matched": {
      const taken = positive(unexplained, "the money to match");
      const principal = positive(event.principal, "a payment's principal");
      const fees = francs(event.buyerFees, "the buyer's fees");
      const more = taken - within(principal + fees, taken, "the payment", "there to match");
      return entry(
        { unexplained_funds: taken },
        { ...back(more), customer_funds_pending: principal, buyer_fees: fees },
      );
    }
    case "unexplained_owed_back": {
      const taken = positive(unexplained, "the money to give back");
      return entry({ unexplained_funds: taken }, back(taken));
    }
    case "order_succeeded": {
      const paid = positive(pending, "what the order's payment holds");
      const forShop = Math.min(paid, positive(event.finalPrice, "the final price"));
      return entry(
        { customer_funds_pending: paid },
        { ...back(paid - forShop), conditional_merchant_payable: forShop },
      );
    }
    case "pending_owed_back":
      return entry({ customer_funds_pending: positive(pending, "what the order's payment holds") }, back(pending));
    case "share_owed_back":
      positive(share, "the shop's share at the partner");
      return entry({ conditional_merchant_payable: conditional, merchant_eligible: eligible }, back(share));
    case "share_payable":
      return entry(
        { conditional_merchant_payable: positive(conditional, "the shop's share, waiting") },
        { merchant_eligible: conditional },
      );
    case "refund_confirmed": {
      const amount = within(event.amount, refundPayable, "the refund", "owed back");
      return entry({ buyer_refund_payable: amount }, { partner_clearing: amount });
    }
    case "payout_confirmed": {
      positive(eligible, "the shop's share, ready");
      const amount = francs(event.amount, "what the partner paid out");
      const fees = francs(event.merchantFees, "the shop's fees");
      if (amount + fees !== eligible) throw new RangeError("money: the payout isn't the shop's share, whole");
      return entry({ merchant_eligible: eligible }, { partner_clearing: amount, merchant_fees: fees });
    }
    case "paid_share_owed_back": {
      if (share > 0) throw new RangeError("money: the partner still holds the shop's share");
      const owed = positive(francs(event.kept, "what the shop kept") - receivable, "what the shop doesn't owe yet");
      return entry({ merchant_receivable: owed }, back(owed));
    }
    case "debt_returned": {
      const amount = within(event.amount, receivable, "what came back", "owed by the shop");
      return entry({ partner_clearing: amount }, { merchant_receivable: amount });
    }
    case "payment_taken_back": {
      const amount = positive(event.amount, "what the partner took back");
      return entry({ reversals_to_allocate: amount }, { partner_clearing: amount });
    }
    case "taken_back_covered": {
      const sent = within(event.refundsSent, refundPayable, "the refunds sent", "owed back", 0);
      let left = positive(takenBack, "what was taken back");
      const take = (available: number): number => {
        const taken = Math.min(available, left);
        left -= taken;
        return taken;
      };
      const debits = {
        unexplained_funds: take(Math.max(unexplained, 0)),
        customer_funds_pending: take(pending),
        buyer_refund_payable: take(refundPayable - sent),
        conditional_merchant_payable: event.handedOver ? 0 : take(conditional),
        merchant_eligible: event.handedOver ? 0 : take(eligible),
      };
      return entry(debits, { reversals_to_allocate: positive(takenBack - left, "what the debit still holds") });
    }
    case "taken_back_borne_by_shop": {
      const left = toBear();
      const kept = francs(event.kept, "what the shop kept");
      if (kept > 0 && share > 0) throw new RangeError("money: the partner still holds the shop's share");
      const fromWaiting = Math.min(conditional, left);
      const fromReady = Math.min(eligible, left - fromWaiting);
      const asDebt = Math.min(Math.max(kept - receivable, 0), left - fromWaiting - fromReady);
      return entry(
        {
          conditional_merchant_payable: fromWaiting,
          merchant_eligible: fromReady,
          merchant_receivable: asDebt,
        },
        { reversals_to_allocate: positive(fromWaiting + fromReady + asDebt, "what the shop can bear") },
      );
    }
    case "taken_back_lost":
      return entry({ losses_allocated: toBear() }, { reversals_to_allocate: takenBack });
    case "partner_fee": {
      const amount = positive(event.amount, "the partner's fee");
      return entry({ partner_fees: amount }, { partner_clearing: amount });
    }
    case "money_out_unexplained": {
      const amount = positive(event.amount, "the money that went out");
      return entry({ unexplained_funds: amount }, { partner_clearing: amount });
    }
    case "money_out_lost": {
      const amount = positive(event.amount, "the money lost");
      return entry({ losses_allocated: amount }, { partner_clearing: amount });
    }
    case "own_money_in": {
      if (Object.keys(held).length > 0) throw new RangeError("money: what Mon Bro puts in is no debit's");
      const amount = positive(event.amount, "what Mon Bro put in");
      return entry({ partner_clearing: amount }, { own_funds: amount });
    }
  }
}

/** A debit's first entry: the partner takes one debit's money once (T35), all given back or not. */
function firstOf(held: Balances): void {
  if (Object.keys(held).length > 0) {
    throw new RangeError("money: this debit already has its first entry");
  }
}

/** `amount`, at least `least`, and no more than what there is. */
function within(amount: number, available: number, name: string, what: string, least: 0 | 1 = 1): number {
  if (least === 1) positive(amount, name);
  else francs(amount, name);
  if (amount > available) throw new RangeError(`money: ${name} can't be more than what's ${what}`);
  return amount;
}
