// The refund cap (T39, T41; spec §13, §17; F12): total recovery never exceeds the principal
// actually captured. Spec §17: what's outstanding is the principal captured, less confirmed
// returns, less verified reversals that returned principal to the payer, less amounts reserved by
// outstanding refunds. A refund is an obligation first: its amount is reserved when it's created,
// and stays reserved through every state until it's confirmed paid or verified as never paid. So a
// second instruction can't overlap one in flight: it gets only what's left. A failure, a
// cancellation or an inability to supply returns exactly what's left (T39: "all remaining
// principal").

/**
 * A refund instruction's state, in spec §17's and T41's words: due → submitted → pending →
 * confirmed, or exception → verified retry or resolution. `resolved_unpaid` is the resolution
 * that the partner verified no money moved: the only state that frees the amount. A resolution
 * found paid is `confirmed`; a verified retry is a new instruction, after the old one is
 * `resolved_unpaid`.
 */
export type RefundState = "due" | "submitted" | "pending" | "confirmed" | "exception" | "resolved_unpaid";

const STATES: readonly RefundState[] = ["due", "submitted", "pending", "confirmed", "exception", "resolved_unpaid"];

/** One refund instruction on a purchase's principal. */
export interface RefundInstruction {
  readonly amount: number;
  readonly state: RefundState;
}

/**
 * A purchase's principal: what the partner's evidence shows was captured, and what verified
 * reversals returned to the payer outside any refund (spec §17). A reversal whose effect is
 * unclear is quarantined by its caller, and never passed here as verified.
 */
export interface Principal {
  readonly captured: number;
  readonly reversed: number;
}

function francs(value: number, name: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`money: ${name} is a whole, non-negative number of francs, not ${String(value)}`);
  }
  return value;
}

/**
 * The principal still free to return (spec §17): captured, less verified reversals, less every
 * instruction that holds money (T41).
 */
export function refundable(principal: Principal, instructions: readonly RefundInstruction[]): number {
  const captured = francs(principal.captured, "the captured principal");
  let held = francs(principal.reversed, "the reversed principal");
  for (const instruction of instructions) {
    francs(instruction.amount, "a refund's amount");
    if (!STATES.includes(instruction.state)) {
      throw new RangeError(`money: ${instruction.state} isn't a refund's state`);
    }
    if (instruction.state !== "resolved_unpaid") held += instruction.amount;
  }
  if (held > captured) {
    throw new RangeError(`money: refunds and reversals hold ${String(held)} F of ${String(captured)} F captured (T39)`);
  }
  return captured - held;
}

/**
 * A new instruction of `amount`, due, once it fits within what's refundable; refused otherwise
 * (T41, F12). The caller reserves it in the same transaction that reads the others.
 */
export function reserveRefund(
  principal: Principal,
  instructions: readonly RefundInstruction[],
  amount: number,
): RefundInstruction {
  francs(amount, "the refund's amount");
  if (amount === 0) throw new RangeError("money: a refund is of a positive amount");
  const free = refundable(principal, instructions);
  if (amount > free) {
    throw new RangeError(`money: ${String(amount)} F is more than the ${String(free)} F still refundable (T39, F12)`);
  }
  return { amount, state: "due" };
}
