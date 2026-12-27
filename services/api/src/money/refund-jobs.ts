// Sending a refund to the partner, and asking about it (spec §15, §17, §25; T24, T41, T56; F12, F16;
// docs/plans/stage-4-refunds.md section 4), as every instruction is (./instruction-jobs.ts): here's what's its own.

import type { Deps } from "../deps.ts";
import type { ClaimedJob, WorkerDeps } from "../jobs.ts";
import { askInstruction, followInstruction, waitsForPartner, type AskedKind, type Asker } from "./instruction-jobs.ts";
import { leavesAgain } from "./instruction-word.ts";
import type { PartnerReply } from "./partner-talk.ts";
import type { PartnerAdapter } from "./partner.ts";
import { lockRefund, REFUND, type RefundCase } from "./refund-word.ts";
import { addRefundStep, mayHaveLeft, type StoredRefundState } from "./refunds.ts";

/** What says how one stands. */
export interface Stands {
  readonly state: StoredRefundState;
  readonly trouble: string | null;
}
/**
 * Whether a person may ask about it: it was sent, and isn't settled, or the partner says otherwise than how it ended, or
 * its record is still to be asked.
 */
export const canAskAbout = ({ state, trouble, asking }: Stands & { readonly asking: boolean }): boolean =>
  state === "submitted" || state === "exception" || trouble === "mismatch" || asking;

/** What says whether another may be made in its place. */
export interface MayMakeAgain extends Stands {
  /** Whether its payment is, or more may have left it than we count, for this refund or another, or its shop owes. */
  readonly doubted: boolean;
}
/**
 * Whether finance may have another made for the same sum (T39, T41): the partner said this one failed for good, or never
 * had it, and the payment still holds that sum, neither taken back nor in doubt, with nothing unsettled in any refund of it.
 */
export const canMakeAgain = ({ state, trouble, doubted }: MayMakeAgain): boolean =>
  state === "exception" && trouble === "refused" && !doubted;

/**
 * Whether money may leave the payment for this refund. Not while it's in doubt, since what the partner may never have
 * taken isn't given back; nor while more may have left it than we count, for the buyer or for the shop, since what's left
 * may then not be there; nor while a difference says so, whatever the partner's record answers (F13); nor before the money
 * its shop had been paid is all back (FQ128): another buyer's would pay it.
 */
export const mayLeave = ({
  its,
  paymentDoubted,
  paidOut,
  lacking,
  refunds,
}: Pick<RefundCase, "its" | "paymentDoubted" | "paidOut" | "lacking" | "refunds">): boolean =>
  !its.awaitsRecovery && !paymentDoubted && !paidOut && !lacking && !refunds.some(mayHaveLeft);

const ASKED_REFUND: AskedKind<RefundCase> = {
  ...REFUND,
  lock: lockRefund,
  waits: (refund) => refund.state === "due" || waitsForPartner(refund),
  canAsk: (refund) => canAskAbout({ ...refund, asking: refund.askSince !== null }),
  leaves: async (tx, held) => {
    if (!mayLeave(held)) return "held";
    // One the partner never had goes again on a word just heard of it (T41).
    if (held.its.sentAt !== null && !(await leavesAgain(tx, REFUND, held))) return "asks";
    await addRefundStep(tx, held.its.id, { kind: "sent" }, held.now);
    return "leaves";
  },
  sending: ({ sentAt }, at) => ({
    state: "submitted",
    to_send: false,
    sent_at: at,
    ...(sentAt === null ? { first_sent_at: at } : {}),
  }),
  send: (partner, { its: { reference, amountXof: amount }, merchant, collection }) =>
    partner.requestRefund({ reference, amount, merchant, collection }),
  lookup: (partner, reference) => partner.lookupRefund(reference),
};

/**
 * Sends a refund's instruction, or asks the partner what became of it, and applies what it answers. Only the worker's
 * turn sends, so only its turn finds one `held`.
 */
export async function askRefund(
  deps: Pick<Deps, "sql" | "clock">,
  partner: PartnerAdapter,
  refundId: string,
  asker: "worker",
): Promise<PartnerReply | "held">;
export async function askRefund(
  deps: Pick<Deps, "sql" | "clock">,
  partner: PartnerAdapter,
  refundId: string,
  asker: Exclude<Asker, "worker">,
  patienceMs?: number,
): Promise<PartnerReply>;
export function askRefund(
  deps: Pick<Deps, "sql" | "clock">,
  partner: PartnerAdapter,
  refundId: string,
  asker: Asker,
  patienceMs?: number,
): Promise<PartnerReply | "held"> {
  return askInstruction(deps, ASKED_REFUND, partner, refundId, asker, patienceMs);
}

/** The worker's `refund.follow`: sends a refund, then asks until its outcome is known (T41). */
export const followRefund = (deps: WorkerDeps, job: ClaimedJob): Promise<string> =>
  followInstruction(deps, ASKED_REFUND, job);
