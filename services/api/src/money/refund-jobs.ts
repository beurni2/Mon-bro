// Sending a refund to the partner, and asking about it (spec §15, §17, §25; T24, T41, T56; F12, F16;
// docs/plans/stage-4-refunds.md section 4). `askRefund` is the one place that does, for the worker's `refund.follow` and
// for Studio's « Vérifier »: it writes down what it does, calls the partner with no transaction open, then has its answer
// applied (./refund-word.ts).
//
// Only the worker sends. A call without an answer is asked about, never sent as another; and when the partner says it
// never had the instruction, the very same one goes again, under the same reference.

import type { Deps } from "../deps.ts";
import { newId } from "../ids.ts";
import { jobAt, type ClaimedJob, type WorkerDeps } from "../jobs.ts";
import { later, pgInstant } from "../time/instants.ts";
import { ASKED_RECENTLY_MS, askAgain, hearPartner, PATIENCE_MS, unheard, type PartnerReply } from "./partner-talk.ts";
import type { PartnerAdapter } from "./partner.ts";
import { applyRefundWord, lockRefund, type RefundCase } from "./refund-word.ts";
import { addRefundStep, changeRefund, mayHaveLeft, waitsForPartner, type StoredRefundState } from "./refunds.ts";

/** Who asks: the worker, which alone sends the instruction, or an operator, with their reason. */
export type RefundAsker = "worker" | { readonly operatorId: string; readonly reason: string };

/** What says how one stands. */
export interface Stands {
  readonly state: StoredRefundState;
  readonly trouble: string | null;
}
/** Whether a person may ask about it: it was sent, and isn't settled, or the partner says otherwise than how it ended. */
export const canAskAbout = ({ state, trouble }: Stands): boolean =>
  state === "submitted" || state === "exception" || trouble === "mismatch";

/** What says whether another may be made in its place. */
export interface MayMakeAgain extends Stands {
  /** Whether its payment is, or more may have left it than we count: for this refund, or for another. */
  readonly doubted: boolean;
}
/**
 * Whether finance may have another made for the same sum (T39, T41): the partner said this one failed for good, and the
 * payment still holds that sum, neither taken back nor in doubt, with nothing unsettled in any refund of it.
 */
export const canMakeAgain = ({ state, trouble, doubted }: MayMakeAgain): boolean =>
  state === "exception" && trouble === "refused" && !doubted;

/**
 * Whether money may leave the payment. Not while it's in doubt, since what the partner may never have taken isn't given
 * back; nor while more may have left it than we count, since what's left may then not be there.
 */
export const mayLeave = ({ paymentDoubted, refunds }: Pick<RefundCase, "paymentDoubted" | "refunds">): boolean =>
  !paymentDoubted && !refunds.some(mayHaveLeft);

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
  asker: Exclude<RefundAsker, "worker">,
  patienceMs?: number,
): Promise<PartnerReply>;
export async function askRefund(
  deps: Pick<Deps, "sql" | "clock">,
  partner: PartnerAdapter,
  refundId: string,
  asker: RefundAsker,
  patienceMs = PATIENCE_MS,
): Promise<PartnerReply | "held"> {
  const question = await deps.sql.begin(async (tx) => {
    const held = await lockRefund(tx, deps.clock, partner, refundId);
    const { refund, now, merchant, collection } = held;
    const { reference, amountXof: amount, askedAt } = refund;
    if (asker === "worker" ? !waitsForPartner(refund) : !canAskAbout(refund)) return "nothing_to_ask";
    const send = asker === "worker" && refund.toSend;
    if (send && !mayLeave(held)) return "held";
    if (!send && askedAt !== null && now.epochMicroseconds < later(askedAt, ASKED_RECENTLY_MS)) return "asked_recently";
    const at = pgInstant(now.epochMicroseconds);
    if (send) await addRefundStep(tx, refund.id, { kind: "sent" }, now);
    else if (asker !== "worker")
      await addRefundStep(tx, refund.id, { kind: "asked", byOperator: asker.operatorId, note: asker.reason }, now);
    await changeRefund(tx, refund, now, {
      asked_at: at,
      ...(send ? { state: "submitted", to_send: false, sent_at: at } : {}),
      ...(send && refund.sentAt === null ? { first_sent_at: at } : {}),
    });
    return {
      instruction: { reference, amount, merchant, collection },
      send,
      askedAt: now.epochMicroseconds,
      version: refund.version + 1,
    };
  });
  if (typeof question === "string") return question;

  const { instruction, send, askedAt, version } = question;
  const { reference } = instruction;
  const heard = await hearPartner(
    deps,
    partner,
    { kind: "refund", reference },
    () => (send ? partner.requestRefund(instruction) : partner.lookupRefund(reference)),
    asker === "worker" ? null : patienceMs,
  );
  return deps.sql.begin(async (tx) => {
    const held = await lockRefund(tx, deps.clock, partner, refundId);
    if (heard === null) {
      const [last] = await tx<{ kind: string }[]>`
        SELECT kind FROM app.refund_event WHERE refund_id = ${refundId} ORDER BY seq DESC LIMIT 1
      `;
      if (last?.kind !== "no_answer") await addRefundStep(tx, refundId, { kind: "no_answer" }, held.now);
      // The worker's own turn may be hours away, and it waits longer than a person does.
      if (asker !== "worker")
        await jobAt(tx, "refund.follow", refundId, newId("job"), later(askedAt, ASKED_RECENTLY_MS), held.now);
      return "unreachable";
    }
    await applyRefundWord(tx, held, {
      from: "record",
      ...heard,
      askedAt,
      latest: held.refund.version === version && !(await unheard(tx, partner, reference)),
      byPerson: asker !== "worker",
    });
    return "answered";
  });
}

/** The worker's `refund.follow`: sends a refund, then asks until its outcome is known (T41). */
export async function followRefund(deps: WorkerDeps, job: ClaimedJob): Promise<string> {
  const [refund] = await deps.sql<{ provider: string; environment: string }[]>`
    SELECT provider, environment FROM app.refund WHERE id = ${job.subjectId}
  `;
  const { partner } = deps;
  const ours = refund?.provider === partner?.provider && refund?.environment === partner?.environment;
  const turn = partner !== undefined && ours ? await askRefund(deps, partner, job.subjectId, "worker") : "no_partner";
  return askAgain(deps, job, "refund", turn);
}
