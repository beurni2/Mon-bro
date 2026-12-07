// Amounts as T48 writes them: whole francs, groups of three split by a narrow no-break space
// (U+202F), and a no-break space (U+00A0) before "F" and before "CFA", so the figure and its unit
// never part at a line end (ux §22: "keep numbers with units"). Money is whole F CFA (T38).

const NNBSP = "\u202F";
const NBSP = "\u00A0";

function whole(francs: number): number {
  if (!Number.isSafeInteger(francs) || francs < 0) {
    throw new RangeError(`An amount is a whole, non-negative, safe number of francs: got ${String(francs)}`);
  }
  return francs;
}

function grouped(francs: number): string {
  return String(whole(francs)).replace(/\B(?=(?:\d{3})+$)/gu, NNBSP);
}

/** "15 000 F CFA": for payment buttons, receipts and summaries (T48). */
export function formatAmount(francs: number): string {
  return `${grouped(francs)}${NBSP}F${NBSP}CFA`;
}

/**
 * "13 500 F": the short form the specs use inside cards and actions ("Prix provisoire · 12 000 F",
 * spec §22; "Je participe · 3 000 F", spec §10.3 and ux B16). A payment button that takes the
 * money, and a receipt, use `formatAmount`, which repeats the currency (T48).
 */
export function formatAmountShort(francs: number): string {
  return `${grouped(francs)}${NBSP}F`;
}

/**
 * "13500 francs CFA": for an accessibility label (ux §22: "read money as an amount plus 'francs CFA'").
 * The figure has no separator, so a screen reader reads it as one number ("treize mille cinq
 * cents"); 0 and 1 take the singular, as French writes them.
 */
export function spokenAmount(francs: number): string {
  const n = whole(francs);
  return `${String(n)} ${n <= 1 ? "franc" : "francs"} CFA`;
}
