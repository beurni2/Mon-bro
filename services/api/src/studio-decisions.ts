// A decision about a shop's money, and the answer to its appeal (the contract's previewStudioCaseDecision,
// decideStudioCase and answerStudioShopAppeal; S07; spec §17, §19; FQ71, FQ125, FQ128; ADR-057, ADR-077; T1, T9, T24,
// T32, T38, T39, T41, T42, T43, T54; docs/plans/stage-4-disputes.md section 7). An administrator's alone.
//
// A problem with a shop ends in one of two ways: supplied as agreed, and its case no longer holds that sale's money; or
// given back, and all that's left of what its buyer paid through the partner is owed to them. No amount is typed: the
// server's preview says what each would move, and the decision applies exactly that, or nothing.
//
// Given back once the partner has paid the shop, the shop owes that money, the refund waits for it, and a case follows it
// (docs/plans/stage-4-paid-decisions.md).
//
// Locks: the case `FOR UPDATE`, then its order, then what the money's entries lock after it (ADR-077); the clock and the
// policy after the first two (T1).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { openDebtCase } from "./money-recovery.ts";
import { us } from "./money/reads.ts";
import { giveBack, lockOrder, wouldGiveBack, type GivesBack, type PaidOrder } from "./money/paid-orders.ts";
import { bornByShare } from "./money/payment-word.ts";
import { payoutUnsure } from "./money/payouts.ts";
import { reasonsOf, saleMoney, type HoldReason } from "./money/shares.ts";
import type { Refused } from "./pro.ts";
import { send } from "./respond.ts";
import { answerSideAppeal, backWaitsFor, decideSide, sideOf, type CaseDecision, type HeldSide } from "./shop-side.ts";
import { stepOnCase } from "./studio-cases.ts";
import { caseOperator, decided, mayDecide } from "./studio-support.ts";
import { studioActor } from "./studio-verification.ts";
import { addEvent, bumpCase, lockCaseAndOrder, type LockedCase } from "./support-cases.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, later, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** How long a preview may be applied. */
const PREVIEW_MS = 10 * 60_000;

/** The ends open now for a case that waits for one, and what each would move. */
interface Ends {
  readonly side: HeldSide;
  readonly order: PaidOrder;
  /** What would still hold the shop's money, once this case doesn't; null on a buyer's appeal, which is answered instead. */
  readonly agreed: readonly HoldReason[] | null;
  /** Null while the shop has to be asked, or has time to answer; and while its payout is on its way. */
  readonly back: GivesBack | null;
  readonly backWaitsFor: ReturnType<typeof backWaitsFor>;
}

async function endsNow(tx: Tx, caseId: string, { state }: LockedCase, now: ServerNow): Promise<Ends> {
  const side = await sideOf(tx, caseId);
  if (side?.orderId == null) throw new Error("studio-decisions: a problem with a shop without its sale");
  const order = await lockOrder(tx, side.orderId);
  const sale = await saleMoney(tx, order.id, now);
  // As it would stand right after: its hours still to come (FQ125), so nothing of what holds every sale of the shop.
  const stillHeldBy = reasonsOf(sale.own_holds).filter((reason) => reason !== "dispute");
  const waitsFor = backWaitsFor(side, now);
  // While its payout is on its way, or the partner says otherwise than we hold of one, only its word can say where that
  // money is (`api/st4-waiting-decisions`).
  const mayGoBack = waitsFor === null && !(await payoutUnsure(tx, order.id));
  return {
    side,
    order,
    agreed: state === "appealed" ? null : stillHeldBy,
    back: mayGoBack ? await wouldGiveBack(tx, order) : null,
    backWaitsFor: waitsFor,
  };
}

/** One end, as the preview says it (the contract's StudioCaseEnd): none waits for a payout yet. */
const endOf = (decision: CaseDecision, more: object) => ({
  decision,
  refund_xof: 0,
  shop_loses_xof: 0,
  shop_owes_xof: 0,
  waits_for_payout: false,
  still_held_by: [],
  ...more,
});

/**
 * What each decision open now would move (previewStudioCaseDecision): the operator's own, for ten minutes. A case with
 * nothing to decide answers STATE_CONFLICT. It changes nothing.
 */
export async function previewStudioCaseDecision(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const operationId = "previewStudioCaseDecision";
  const answer = await deps.sql.begin(async (tx) => {
    const first = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const held = await lockCaseAndOrder(tx, caseId);
    if (held === undefined) return { refusal: "NOT_FOUND" as const };
    const now = await deps.clock.sample(tx);
    const operator = caseOperator(request, operationId, held.kind, now);
    if ("refusal" in operator) return operator;
    if (!mayDecide(held)) return { refusal: "STATE_CONFLICT" as const };
    const { agreed, back, backWaitsFor: waitsFor } = await endsNow(tx, caseId, held, now);
    const id = newId("dpv");
    const expiresAt = later(now.epochMicroseconds, PREVIEW_MS);
    await tx`
      INSERT INTO app.case_decision_preview (id, case_id, operator_id, refund_xof, shop_loses_xof, shop_owes_xof,
                                             still_held_by, created_at, expires_at)
      VALUES (${id}, ${caseId}, ${operator.userId}, ${back?.refundXof ?? null}, ${back?.shopLosesXof ?? null},
              ${back?.shopOwesXof ?? 0}, ${agreed === null ? null : [...agreed]}, ${pgInstant(now.epochMicroseconds)}, ${pgInstant(expiresAt)})
    `;
    const [about] = await tx<{ simulated: boolean }[]>`
      SELECT p.simulated FROM app.support_case c JOIN app.payment p ON p.id = c.payment_id WHERE c.id = ${caseId}
    `;
    return {
      value: {
        preview_id: id,
        case_id: caseId,
        simulated: about?.simulated,
        ends: [
          ...(agreed === null ? [] : [endOf("supplied_as_agreed", { still_held_by: agreed })]),
          ...(back === null
            ? []
            : [
                endOf("given_back", {
                  refund_xof: back.refundXof,
                  shop_loses_xof: back.shopLosesXof,
                  shop_owes_xof: back.shopOwesXof,
                }),
              ]),
        ],
        ...(waitsFor === null ? {} : { given_back_waits_for: waitsFor }),
        expires_at: contractInstant(expiresAt),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioCaseDecisionPreview", answer.value);
}

/** What the operator previewed for this case, or none (another's reads as none, T7). */
async function previewOf(tx: Tx, previewId: string, caseId: string, operatorId: string) {
  const [row] = await tx<
    {
      refund_xof: string | null;
      shop_loses_xof: string | null;
      shop_owes_xof: string;
      still_held_by: HoldReason[] | null;
      expires_us: string;
      used: boolean;
    }[]
  >`
    SELECT refund_xof, shop_loses_xof, shop_owes_xof, still_held_by, ${us(tx, tx`expires_at`)} AS expires_us,
           EXISTS (SELECT 1 FROM app.support_case c WHERE c.decision_preview_id = p.id) AS used
    FROM app.case_decision_preview p WHERE id = ${previewId} AND case_id = ${caseId} AND operator_id = ${operatorId}
  `;
  return row;
}

/** Whether giving back would still move what the preview said: every sum, and out of whose money. */
const sameBack = (preview: NonNullable<Awaited<ReturnType<typeof previewOf>>>, back: GivesBack | null): boolean =>
  back !== null &&
  preview.refund_xof === String(back.refundXof) &&
  preview.shop_loses_xof === String(back.shopLosesXof) &&
  preview.shop_owes_xof === String(back.shopOwesXof);

interface Decision {
  readonly preview_id: string;
  readonly decision: CaseDecision;
  readonly product?: "returned" | "never_received";
  readonly message: string;
  readonly shop_message: string;
  readonly reason: string;
}

/**
 * Decides a case about a shop's money, as previewed (decideStudioCase), in one transaction (T54): the money, the shop's
 * side, the case, its step and its reason. In turn: a preview that isn't the operator's own for this case, missing,
 * naming it; nothing left to decide, or giving back not open yet, STATE_CONFLICT; a product handed over that nothing is
 * said of, or one said of a sale that wasn't, INVALID_REQUEST naming `product`; a preview past its time, used
 * already, or whose sums moved since, PREVIEW_STALE.
 *
 * Given back, the buyer is owed all that's left of what they paid through the partner, and the refund leaves by itself,
 * or once the shop has given back what it was already paid. On their appeal, it answers it, and its resolution takes the
 * first one's place.
 */
export async function decideStudioCase(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const body = request.body as Decision;
  const conflict: Refused = { refusal: "STATE_CONFLICT" };
  return stepOnCase(deps, request, reply, {
    operationId: "decideStudioCase",
    run: async (tx, held, operatorId, now) => {
      const preview = await previewOf(tx, body.preview_id, caseId, operatorId);
      if (preview === undefined) return { refusal: "NOT_FOUND", facts: { param: "preview_id" } };
      if (!mayDecide(held)) return conflict;
      const { side, order, agreed, back } = await endsNow(tx, caseId, held, now);
      const givesBack = body.decision === "given_back";
      if ((givesBack ? back : agreed) === null) return conflict;
      if ((givesBack && order.handedOver) !== (body.product !== undefined))
        return { refusal: "INVALID_REQUEST", facts: { param: "product" } };
      const same = givesBack ? sameBack(preview, back) : preview.still_held_by?.join() === agreed?.join();
      const over = preview.used || now.epochMicroseconds >= (fromMicros(preview.expires_us) ?? 0n);
      if (over || !same) return { refusal: "PREVIEW_STALE" };

      const debtId = givesBack ? await giveBack(tx, order, caseId, now) : null;
      if (givesBack && order.paidBy !== null) await bornByShare(tx, order.paidBy, now);
      if (debtId !== null) await openDebtCase(tx, debtId, now);
      const words = { message: body.shop_message, operatorId, requestId: request.id };
      const notPaidXof = givesBack ? (back?.shopLosesXof ?? 0) : 0;
      await decideSide(tx, side, { outcome: body.decision, notPaidXof }, words, now);
      const contested = held.state === "appealed";
      const step = contested ? "appeal_answered" : "resolved";
      await addEvent(tx, caseId, { kind: step, text: body.message, photos: 0, operatorId }, now);
      const at = pgInstant(now.epochMicroseconds);
      const answers = tx`, appeal_answer = ${body.message}, appeal_reason = ${body.reason}, answered_by = ${operatorId},
                         answered_at = ${at}`;
      const version = await bumpCase(
        tx,
        caseId,
        now,
        tx`state = 'resolved', outcome = 'closed', decision = ${body.decision},
           decision_preview_id = ${body.preview_id}, given_back_xof = ${givesBack ? (back?.refundXof ?? 0) : 0},
           product = ${body.product ?? null}, resolution_message = ${body.message}, resolution_reason = ${body.reason},
           resolved_by = ${operatorId}, resolved_at = ${at}, next_news_at = NULL ${contested ? answers : tx``}`,
      );
      await decided(tx, request, operatorId, held, caseId, "support_case.decide", body.reason, version, now);
      return version;
    },
  });
}

/**
 * Answers the shop that contested a decision (answerStudioShopAppeal): it moves no money, its buyer isn't told, and the
 * case goes back to what it was (T9; FQ128). None that waits, STATE_CONFLICT.
 */
export async function answerStudioShopAppeal(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { case_id: caseId } = request.params as { case_id: string };
  const { message, reason } = request.body as { readonly message: string; readonly reason: string };
  return stepOnCase(deps, request, reply, {
    operationId: "answerStudioShopAppeal",
    action: "support_case.answer_shop_appeal",
    reason,
    run: async (tx, _held, operatorId, now) => {
      const side = await sideOf(tx, caseId);
      if (side?.state !== "appealed") return { refusal: "STATE_CONFLICT" };
      await answerSideAppeal(tx, side, { message, operatorId, requestId: request.id }, now);
      return bumpCase(tx, caseId, now);
    },
  });
}
