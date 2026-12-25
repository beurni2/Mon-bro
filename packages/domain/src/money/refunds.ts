// The refund cap (T39, T41; spec §13, §17; F12): total recovery never exceeds the principal
// actually captured. Spec §17: what's outstanding is the principal captured, less confirmed
// returns, less verified reversals that returned principal to the payer, less amounts reserved by
// outstanding refunds. A refund is an obligation first: its amount is reserved when it's created,
// and stays reserved through every state until it's confirmed paid, verified as never paid, or
// cancelled, with nothing given back, because the partner took the payment back. So a
// second instruction can't overlap one in flight: it gets only what's left. A failure, a
// cancellation or an inability to supply returns exactly what's left (T39: "all remaining
// principal").

/**
 * A refund instruction's state, in spec §17's and T41's words: due → submitted → pending →
 * confirmed, or exception → verified retry or resolution. Two states free the amount.
 * `resolved_unpaid` is the resolution that the partner verified no money moved: a resolution found
 * paid is `confirmed`, and a verified retry is a new instruction, after the old one is
 * `resolved_unpaid`. `cancelled` is a refund never sent, or that gave nothing back, once the partner
 * took the payment back: its buyer already has that money.
 */
export type RefundState = "due" | "submitted" | "pending" | "confirmed" | "exception" | "resolved_unpaid" | "cancelled";

/** Whether a refund in each state still holds its amount (T41). */
const HOLDS: Readonly<Record<RefundState, boolean>> = {
  due: true,
  submitted: true,
  pending: true,
  confirmed: true,
  exception: true,
  resolved_unpaid: false,
  cancelled: false,
};

export const REFUND_STATES = Object.keys(HOLDS) as readonly RefundState[];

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
    throw new RangeError(`money: ${name} must be a whole, non-negative number of francs`);
  }
  return value;
}

/** Captured, and what verified reversals and the instructions that hold money take from it. */
function tally(principal: Principal, instructions: readonly RefundInstruction[]): { captured: number; held: number } {
  const captured = francs(principal.captured, "the captured principal");
  let held = francs(principal.reversed, "the reversed principal");
  for (const instruction of instructions) {
    francs(instruction.amount, "a refund's amount");
    if (!REFUND_STATES.includes(instruction.state)) {
      throw new RangeError("money: that isn't a refund's state (spec §17)");
    }
    if (HOLDS[instruction.state]) held += instruction.amount;
  }
  return { captured, held };
}

/**
 * The principal still free to return (spec §17): captured, less verified reversals, less every
 * instruction that holds money (T41). Never below zero: when the evidence shows more returned than
 * captured, nothing more is refundable, and `overRecovered` says by how much.
 */
export function refundable(principal: Principal, instructions: readonly RefundInstruction[]): number {
  const { captured, held } = tally(principal, instructions);
  return Math.max(captured - held, 0);
}

/**
 * How much more than the captured principal verified reversals and held refunds return; zero when
 * T39's cap holds. Evidence can show it, for example a reversal verified after a refund was
 * confirmed: then the caller opens a recovery case (spec §17, "Post-settlement reversal") and
 * cancels any refund still `due`, instead of sending more.
 */
export function overRecovered(principal: Principal, instructions: readonly RefundInstruction[]): number {
  const { captured, held } = tally(principal, instructions);
  return Math.max(held - captured, 0);
}

/**
 * A new instruction of `amount`, due, once it fits within what's refundable; refused otherwise
 * (T41, F12). The caller first locks the purchase whose principal this is, in the fixed lock order
 * (T24), then reads its instructions, reserves and commits in that one transaction, so two commands
 * can't both reserve the same remainder.
 */
export function reserveRefund(
  principal: Principal,
  instructions: readonly RefundInstruction[],
  amount: number,
): RefundInstruction {
  francs(amount, "the refund's amount");
  if (amount === 0) throw new RangeError("money: a refund is of a positive amount");
  if (amount > refundable(principal, instructions)) {
    throw new RangeError("money: the refund's amount is more than is still refundable (T39, F12)");
  }
  return { amount, state: "due" };
}
