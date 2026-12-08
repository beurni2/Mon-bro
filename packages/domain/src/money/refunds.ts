// The refund cap (T39, T41; spec §13, §17; F12): total recovery never exceeds the principal
// actually captured. A refund is an obligation first: its amount is reserved when it's created,
// and stays reserved through every state until it's confirmed paid or verified never paid. So a
// second instruction can't overlap one in flight: it gets only what's left.

/** A refund instruction's state (T41). `voided` is the one resolution that frees its amount: verified as never paid. */
export type RefundState = "due" | "submitted" | "pending" | "confirmed" | "exception" | "voided";

const STATES: readonly RefundState[] = ["due", "submitted", "pending", "confirmed", "exception", "voided"];

/** One refund instruction on a purchase's principal. */
export interface RefundInstruction {
  readonly amount: number;
  readonly state: RefundState;
}

function francs(value: number, name: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`money: ${name} is a whole, non-negative number of francs, not ${String(value)}`);
  }
  return value;
}

/** The principal still free to return: `captured`, less every instruction that holds money (T41). */
export function refundable(captured: number, instructions: readonly RefundInstruction[]): number {
  francs(captured, "the captured principal");
  let held = 0;
  for (const instruction of instructions) {
    francs(instruction.amount, "a refund's amount");
    if (!STATES.includes(instruction.state)) {
      throw new RangeError(`money: ${instruction.state} isn't a refund's state`);
    }
    if (instruction.state !== "voided") held += instruction.amount;
  }
  if (held > captured) {
    throw new RangeError(`money: refunds hold ${String(held)} F of ${String(captured)} F captured (T39)`);
  }
  return captured - held;
}

/**
 * A new instruction of `amount`, due, once it fits within what's refundable; refused otherwise
 * (T41, F12). The caller reserves it in the same transaction that reads the others.
 */
export function reserveRefund(
  captured: number,
  instructions: readonly RefundInstruction[],
  amount: number,
): RefundInstruction {
  francs(amount, "the refund's amount");
  if (amount === 0) throw new RangeError("money: a refund is of a positive amount");
  const free = refundable(captured, instructions);
  if (amount > free) {
    throw new RangeError(`money: ${String(amount)} F is more than the ${String(free)} F still refundable (T39, F12)`);
  }
  return { amount, state: "due" };
}
