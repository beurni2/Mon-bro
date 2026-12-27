// Which payout pays each of a branch's sales (spec §16; T38; FQ21, FQ124; docs/plans/stage-4-payout-ceilings.md): none pays
// more than two hundred of them, nor a larger sum than the partner pays at once where the shop's account is, which it would
// refuse whole, day after day. A share is never split. ./payout-jobs.ts asks each day.

/** How many sales one payout pays at most (the contract's StudioPayout). */
export const MOST_SALES = 200;

/** A sale that can be paid: its order, the shop's share, and the payout it waits in, if it does. */
export interface Payable {
  readonly order_id: string;
  readonly amount_xof: number;
  readonly payout_id: string | null;
}

/** The orders one payout pays: one that waits already, by its id, or a new one. */
export interface Part {
  readonly payout_id: string | null;
  /** Those it had already. */
  readonly stay: readonly string[];
  /** Those no payout had, or that theirs had no room for. */
  readonly join: readonly string[];
}

/**
 * The payouts that pay `sales`, given the first collected first: those that wait, the one with the first of these sales
 * first and one that has none left last, then as many new ones as it takes. A sale stays where it waits while it fits
 * there; the others go in the first with room for them, `mostXof` at most, null when the partner names no ceiling. A sale
 * above it goes alone: it keeps no other from being paid.
 */
export function sharedOut(
  sales: readonly Payable[],
  waiting: readonly string[],
  mostXof: number | null,
): readonly Part[] {
  const part = (id: string | null) => ({ payout_id: id, stay: [] as string[], join: [] as string[], xof: 0 });
  const first = (id: string) => {
    const at = sales.findIndex((sale) => sale.payout_id === id);
    return at === -1 ? sales.length : at;
  };
  const parts = waiting.toSorted((a, b) => first(a) - first(b)).map(part);
  const has = ({ stay, join }: Part) => stay.length + join.length;
  const fits = (its: (typeof parts)[number], { amount_xof: amount }: Payable) =>
    has(its) === 0 || (has(its) < MOST_SALES && (mostXof === null || its.xof + amount <= mostXof));
  const moving: Payable[] = [];
  for (const sale of sales) {
    const its = parts.find(({ payout_id: id }) => id === sale.payout_id);
    if (its === undefined || !fits(its, sale)) moving.push(sale);
    else {
      its.stay.push(sale.order_id);
      its.xof += sale.amount_xof;
    }
  }
  for (const sale of moving) {
    let its = parts.find((each) => fits(each, sale));
    if (its === undefined) parts.push((its = part(null)));
    its.join.push(sale.order_id);
    its.xof += sale.amount_xof;
  }
  return parts.map(({ payout_id: id, stay, join }) => ({ payout_id: id, stay, join }));
}
