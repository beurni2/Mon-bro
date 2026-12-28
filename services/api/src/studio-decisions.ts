// A decision about a shop's money, and the answer to its appeal (the contract's previewStudioCaseDecision,
// decideStudioCase and answerStudioShopAppeal; S07; spec §17, §19; FQ71, FQ125, FQ128; ADR-057, ADR-077; T1, T9, T24,
// T32, T38, T39, T41, T42, T43, T54; docs/plans/stage-4-disputes.md section 7). An administrator's alone.
//
// A problem with a shop ends in one of two ways: supplied as agreed, and its case no longer holds that sale's money; or
// given back, and all that's left of what its buyer paid through the partner is owed to them. No amount is typed: the
// server's preview says what each would move, and the decision applies exactly that, or nothing.
//
// A purchase nobody collected (FQ135; ./purchase-cases.ts) ends here one way alone, given back: nobody may give its money
// to the shop, which never handed it over (T43). Its buyer reads no case, so nothing is written to them.
//
// Given back once the partner has paid the shop, the shop owes that money, the refund waits for it, and a case follows it;
// and while a payout with it is on its way, the decision itself waits (docs/plans/stage-4-paid-decisions.md). What a
// decision does is in ./case-decisions.ts.
//
// Locks: the case `FOR UPDATE`, then its order, then what the money's entries lock after it (ADR-077); the clock and the
// policy after the first two (T1).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Deps } from "./deps.ts";
import {
  backNow,
  endCase,
  firstWaiting,
  keepPreview,
  recordDecision,
  type Back,
  type Decided,
} from "./case-decisions.ts";
import { us } from "./money/reads.ts";
import { lockOrder, type PaidOrder } from "./money/paid-orders.ts";
import { reasonsOf, saleMoney, type HoldReason } from "./money/shares.ts";
import type { Refused } from "./pro.ts";
import { send } from "./respond.ts";
import { answerSideAppeal, backWaitsFor, sideOf, type CaseDecision, type HeldSide } from "./shop-side.ts";
import { stepOnCase } from "./studio-cases.ts";
import { caseActor, mayDecide } from "./studio-support.ts";
import { studioActor } from "./studio-verification.ts";
import { bumpCase, lockCaseAndOrder, type LockedWithOrder } from "./support-cases.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** The ends open now for a case that waits for one, and what each would move. */
interface Ends {
  readonly side: HeldSide;
  readonly order: PaidOrder;
  /**
   * What would still hold the shop's money, once this case doesn't; null on a buyer's appeal, which is answered instead,
   * once the shop said that it can't supply it, and for a purchase nobody collected.
   */
  readonly agreed: readonly HoldReason[] | null;
  /** Null while the shop has to be asked, or has time to answer. */
  readonly back: Back | null;
  readonly backWaitsFor: ReturnType<typeof backWaitsFor>;
}

/**
 * What giving back would move: nothing more while another case of that sale (FQ145) has a decision to give back that waits,
 * since that one gives all of it. This one then waits behind it.
 */
async function backLeft(tx: Tx, order: PaidOrder): Promise<Back> {
  if ((await firstWaiting(tx, order.id)) === undefined) return backNow(tx, order);
  return { refundXof: 0, shopLosesXof: 0, shopOwesXof: 0, waits: true };
}

async function endsNow(tx: Tx, caseId: string, { state, kind }: LockedWithOrder, now: ServerNow): Promise<Ends> {
  const side = await sideOf(tx, caseId);
  if (side?.orderId == null) throw new Error("studio-decisions: a problem with a shop without its sale");
  const order = await lockOrder(tx, side.orderId);
  const sale = await saleMoney(tx, order.id, now);
  // As it would stand right after: its hours still to come (FQ125), so nothing of what holds every sale of the shop.
  const stillHeldBy = reasonsOf(sale.own_holds.filter(({ reason, id }) => reason !== "dispute" || id !== caseId));
  // The shop said since that it can't supply it (FQ140), and all its buyer paid is owed back: there's nothing left to ask
  // the shop, and nobody may say any more that it was supplied.
  const [unsupplied] = await tx`SELECT 1 FROM app.paid_order WHERE id = ${order.id} AND ended_because = 'not_supplied'`;
  const waitsFor = unsupplied === undefined ? backWaitsFor(side, now) : null;
  return {
    side,
    order,
    agreed: state === "appealed" || unsupplied !== undefined || kind === "purchase_not_collected" ? null : stillHeldBy,
    back: waitsFor === null ? await backLeft(tx, order) : null,
    backWaitsFor: waitsFor,
  };
}

/** One end, as the preview says it (the contract's StudioCaseEnd). */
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
    const operator = await caseActor(tx, request, operationId, caseId, held, now);
    if ("refusal" in operator) return operator;
    if (!mayDecide(held)) return { refusal: "STATE_CONFLICT" as const };
    const { agreed, back, backWaitsFor: waitsFor } = await endsNow(tx, caseId, held, now);
    const { id, expiresAt } = await keepPreview(
      tx,
      { caseId, operatorId: operator.userId, back, stillHeldBy: agreed },
      now,
    );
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
                  waits_for_payout: back.waits,
                }),
              ]),
        ],
        ...(waitsFor === null ? {} : { given_back_waits_for: waitsFor }),
        expires_at: contractInstant(expiresAt),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, "facts" in answer && answer.facts ? answer.facts : {});
  return send(reply, 200, "studio", "StudioCaseDecisionPreview", answer.value);
}

/** What the operator previewed for this case, or none (another's reads as none, T7). */
async function previewOf(tx: Tx, previewId: string, caseId: string, operatorId: string) {
  const [row] = await tx<
    {
      refund_xof: string | null;
      shop_loses_xof: string | null;
      shop_owes_xof: string;
      waits_for_payout: boolean;
      still_held_by: HoldReason[] | null;
      expires_us: string;
      used: boolean;
    }[]
  >`
    SELECT refund_xof, shop_loses_xof, shop_owes_xof, waits_for_payout, still_held_by, ${us(tx, tx`expires_at`)} AS expires_us,
           EXISTS (SELECT 1 FROM app.support_case c WHERE c.decision_preview_id = p.id) AS used
    FROM app.case_decision_preview p WHERE id = ${previewId} AND case_id = ${caseId} AND operator_id = ${operatorId}
  `;
  return row;
}

/** Whether giving back would still do what the preview said: every sum, out of whose money, and now or later. */
const sameBack = (preview: NonNullable<Awaited<ReturnType<typeof previewOf>>>, back: Back | null): boolean =>
  back !== null &&
  preview.waits_for_payout === back.waits &&
  preview.refund_xof === String(back.refundXof) &&
  preview.shop_loses_xof === String(back.shopLosesXof) &&
  preview.shop_owes_xof === String(back.shopOwesXof);

interface Decision {
  readonly preview_id: string;
  readonly decision: CaseDecision;
  readonly product?: "returned" | "never_received";
  readonly message?: string;
  readonly shop_message: string;
  readonly reason: string;
}

/**
 * Decides a case about a shop's money, as previewed (decideStudioCase), in one transaction (T54): the money, the shop's
 * side, the case, its step and its reason. In turn: a preview that isn't the operator's own for this case, missing,
 * naming it; nothing left to decide, or giving back not open yet, STATE_CONFLICT; a product handed over that nothing is
 * said of, or one said of a sale that wasn't, INVALID_REQUEST naming `product`, and words to a buyer who doesn't read
 * the case, or none to one who does, naming `message`; a preview past its time, used
 * already, or whose sums moved since, PREVIEW_STALE.
 *
 * Given back, the buyer is owed all that's left of what they paid through the partner, and the refund leaves by itself,
 * or once the shop has given back what it was already paid; and while only the partner can say whether it was, the
 * decision is recorded, and the case stays as it is until then.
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
    action: "support_case.decide",
    reason: body.reason,
    run: async (tx, held, operatorId, now) => {
      const preview = await previewOf(tx, body.preview_id, caseId, operatorId);
      if (preview === undefined) return { refusal: "NOT_FOUND", facts: { param: "preview_id" } };
      if (!mayDecide(held)) return conflict;
      const { side, order, agreed, back } = await endsNow(tx, caseId, held, now);
      const givesBack = body.decision === "given_back";
      if ((givesBack ? back : agreed) === null) return conflict;
      if ((givesBack && order.handedOver) !== (body.product !== undefined))
        return { refusal: "INVALID_REQUEST", facts: { param: "product" } };
      if ((held.kind === "purchase_not_collected") !== (body.message === undefined))
        return { refusal: "INVALID_REQUEST", facts: { param: "message" } };
      const same = givesBack ? sameBack(preview, back) : preview.still_held_by?.join() === agreed?.join();
      const over = preview.used || now.epochMicroseconds >= (fromMicros(preview.expires_us) ?? 0n);
      if (over || !same) return { refusal: "PREVIEW_STALE" };

      const { preview_id: previewId, decision, shop_message: shopMessage, reason } = body;
      const { product = null, message = null } = body;
      const decided: Decided = { decision, previewId, operatorId, product, message, shopMessage, reason };
      const sale = { caseId, held, side, order };
      return givesBack && back?.waits === true
        ? recordDecision(tx, caseId, decided, now)
        : endCase(tx, sale, decided, givesBack ? back : null, request.id, now);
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
