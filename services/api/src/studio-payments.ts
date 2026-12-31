// Studio's payments (the contract's listStudioPaymentsToCheck, searchStudioPayments, getStudioPayment and
// checkStudioPayment, and the overview's « Finances »; S01, S09; spec §15, §19, §27, §32; T1, T7, T9, T13, T34, T41, T43,
// T56; docs/plans/stage-4-payment-reads.md). For finance and administration alone, and every read is in the audit trail:
// who and when, and for one payment, which. What was searched is never kept.
//
// The partner's word stands beside ours, each with its time. Its messages and answers as they came are never read here.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { MONEY_CASES } from "./authz/decide.ts";
import { audit } from "./command.ts";
import type { Deps } from "./deps.ts";
import {
  askAbout,
  canCheck,
  confirmedAt,
  holdStill,
  paymentRows,
  settlesSince,
  studioOrder,
  toSettle,
  type PaymentRow,
} from "./money/payment-reads.ts";
import { differencesOpen } from "./money/difference-reads.ts";
import { toCoverXof } from "./money/own-funds.ts";
import { caseShown, differenceShown, historyOf, instantOf, wordOf } from "./money/reads.ts";
import { payoutsWaiting } from "./money/payout-reads.ts";
import { refundRows, refundStateOf, refundSummary, refundToCheck } from "./money/refund-reads.ts";
import { takeRead } from "./read-limits.ts";
import { branchOf } from "./reservations.ts";
import { send } from "./respond.ts";
import { shopAppeals } from "./side-state.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** The most payments a search answers (the contract's StudioPaymentSearchResult). */
const SEARCH_LIMIT = 50;

const record = (
  tx: Tx,
  request: FastifyRequest,
  operatorId: string,
  action: "payment.list" | "payment.search" | "payment.read" | "payment.check",
  paymentId: string | null,
  now: ServerNow,
) =>
  audit(tx, {
    actorId: operatorId,
    action,
    targetType: paymentId === null ? null : "payment",
    targetId: paymentId,
    reason: null,
    requestId: request.id,
    now,
  });

// ---- What a payment reads as.

/** Who acts next: the partner while only time passed, whom the server keeps asking; else someone here. */
const waitsFor = (trouble: string) => (trouble === "no_answer" ? "partner" : "operator");

/** What's to be settled about it (the contract's `check`). */
const checkOf = ({ trouble, since_us: since }: PaymentRow) =>
  trouble === null || since === null ? null : { trouble, since: instantOf(since), waits_for: waitsFor(trouble) };

const received = ({ taken_xof: taken }: PaymentRow) => (taken === null ? {} : { received_xof: taken });

/** One payment as finance reads it (the contract's StudioPayment). */
async function studioPayment(tx: Tx, deps: Pick<Deps, "storage">, row: PaymentRow, now: ServerNow) {
  const { order } = row;
  const check = checkOf(row);
  const refunds = await refundRows(tx, tx`p.id = ${row.id} ORDER BY r.created_at, r.id COLLATE "C"`, now);
  return {
    id: row.id,
    reference: row.reference,
    ...(row.provider_reference === null ? {} : { provider_reference: row.provider_reference }),
    ...(order === null
      ? {}
      : {
          account_reference: order.account_reference,
          kind: order.payment_model,
          amount_xof: order.due_now_xof,
          fees_xof: order.buyer_fees_xof,
          started_at: instantOf(row.started_us),
          order: await studioOrder(tx, deps, order, now),
        }),
    state: row.state,
    simulated: row.simulated,
    currency: "XOF",
    ...received(row),
    ...(row.for_another_shop ? { for_another_shop: true } : {}),
    ...(row.network === null ? {} : { network: row.network }),
    ...wordOf(row),
    has_place: row.has_place,
    ...(row.repeats === null ? {} : { repeats: row.repeats }),
    refunds: refunds.map(refundSummary),
    confirmed_back_xof: row.back_xof,
    refund_owed_xof: row.owed_xof,
    ...(row.state === "reversed" ? { taken_back_xof: row.taken_back_xof } : {}),
    ...(check === null ? {} : { check }),
    ...caseShown(row.about_for_studio),
    ...(row.recovery === null ? {} : { recovery_case: row.recovery }),
    ...differenceShown(row.difference),
    history: await historyOf(tx, "payment", row.id),
    can_check: canCheck(row),
    ...confirmedAt(row),
    ...(row.reversed_us === null ? {} : { reversed_at: instantOf(row.reversed_us) }),
    updated_at: instantOf(row.updated_us),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/** One payment at one instant, or none: held still, then the clock (T1). */
async function readOne(tx: Tx, deps: Pick<Deps, "clock" | "storage">, paymentId: string) {
  if (!(await holdStill(tx, paymentId))) return undefined;
  const now = await deps.clock.sample(tx);
  const [row] = await paymentRows(tx, tx`p.id = ${paymentId}`, now);
  return row && { value: await studioPayment(tx, deps, row, now), now };
}

/** One payment (getStudioPayment; S09). */
export async function getStudioPayment(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { payment_id: paymentId } = request.params as { payment_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "getStudioPayment", now);
    if ("refusal" in operator) return operator;
    const read = await readOne(tx, deps, paymentId);
    if (read === undefined) return { refusal: "NOT_FOUND" as const };
    await record(tx, request, operator.userId, "payment.read", paymentId, read.now);
    return { value: read.value };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioPayment", answer.value);
}

/** « Vérifier le statut » (checkStudioPayment; S09): the same question as the buyer's, under the operator's name (T41). */
export async function checkStudioPayment(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { payment_id: paymentId } = request.params as { payment_id: string };
  const may = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "checkStudioPayment", now);
    if ("refusal" in operator) return operator;
    const [found] = await tx`SELECT 1 FROM app.payment WHERE id = ${paymentId}`;
    if (found === undefined) return { refusal: "NOT_FOUND" as const };
    await record(tx, request, operator.userId, "payment.check", paymentId, now);
    return operator;
  });
  if ("refusal" in may) return problem(reply, may.refusal);
  const said = await askAbout(deps, paymentId, { operatorId: may.userId });
  const read = await deps.sql.begin((tx) => readOne(tx, deps, paymentId));
  if (read === undefined) throw new Error("studio-payments: a payment went missing");
  return send(reply, 200, "studio", "StudioPaymentCheck", { reply: said, payment: read.value });
}

// ---- À vérifier.

/** The list's order: what waits for someone here first, then since when. */
const forPartner = (tx: Tx) => tx`(p.trouble IS NULL)::int4`;
/** A row's place in it, as its page saw it: a payment that moves meanwhile makes no other be skipped. */
const cursorOf = ({ id, trouble, since_us: since }: PaymentRow) =>
  `${waitsFor(trouble ?? "no_answer") === "partner" ? "p" : "o"}.${since ?? "0"}.${id}`;
const CURSOR = /^([op])\.(\d{1,17})\.([A-Za-z0-9_-]{1,64})$/u;

/** S09 / À vérifier (listStudioPaymentsToCheck): what there's something to settle about, never every payment. */
export async function listStudioPaymentsToCheck(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { campaign_id?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioPaymentsToCheck", now);
    if ("refusal" in operator) return operator;
    let after = tx`true`;
    if (query.cursor !== undefined) {
      const [, mark, since, id] = CURSOR.exec(query.cursor) ?? [];
      if (mark === undefined || since === undefined || id === undefined) return { invalid: "cursor" };
      after = tx`(${forPartner(tx)}, ${settlesSince(tx)}, p.id COLLATE "C")
                 > (${mark === "p" ? 1 : 0}::int4, ${pgInstant(BigInt(since))}::timestamptz, ${id}::text COLLATE "C")`;
    }
    const at = pgInstant(now.epochMicroseconds);
    const plan = query.campaign_id === undefined ? tx`true` : tx`joined.campaign_id = ${query.campaign_id}`;
    const rows = await paymentRows(
      tx,
      tx`${toSettle(tx, at)} AND ${plan} AND ${after}
         ORDER BY ${forPartner(tx)}, ${settlesSince(tx)}, p.id COLLATE "C" LIMIT ${limit + 1}`,
      now,
    );
    await record(tx, request, operator.userId, "payment.list", null, now);
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map((row) => ({
          id: row.id,
          reference: row.reference,
          simulated: row.simulated,
          state: row.state,
          ...checkOf(row),
          ...(row.order === null
            ? {}
            : { asked_xof: row.order.due_now_xof + row.order.buyer_fees_xof, branch: branchOf(row.order) }),
          ...received(row),
          ...wordOf(row),
        })),
        ...(last === undefined ? {} : { next_cursor: cursorOf(last) }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioPaymentToCheckPage", answer.page);
}

/**
 * « Finances » in À traiter (getStudioOverview; S01): what waits for someone here, late refunds too; the cases about
 * money, for whoever reads no other (`cases`), since support's count has them already; and what Mon Bro has to put at the
 * partner, when that's something (FQ149). None without a partner.
 */
export async function financeWork(
  tx: Tx,
  deps: Pick<Deps, "partner">,
  now: ServerNow,
  cases: boolean,
): Promise<Record<string, unknown> | undefined> {
  if (deps.partner === undefined) return undefined;
  const toCover = await toCoverXof(tx, deps.partner);
  const [counted] = await tx<{ payments: number; refunds: number; cases: number }[]>`
    SELECT (SELECT count(*) FROM app.payment WHERE trouble IS NOT NULL)::int4 AS payments,
           (SELECT count(*) FROM app.refund r
            WHERE ${refundToCheck(tx, pgInstant(now.epochMicroseconds))})::int4 AS refunds,
           (SELECT count(*) FROM app.support_case c
            WHERE (c.state <> 'resolved' OR ${shopAppeals(tx)}) AND c.kind = ANY (${[...MONEY_CASES]}))::int4 AS cases
  `;
  return {
    payments_to_check: counted?.payments ?? 0,
    refunds_to_check: counted?.refunds ?? 0,
    ...(await payoutsWaiting(tx, now)),
    differences_to_examine: await differencesOpen(tx),
    ...(cases ? { money_cases: counted?.cases ?? 0 } : {}),
    ...(toCover === 0 ? {} : { to_cover_xof: toCover }),
    simulated: deps.partner.simulated,
  };
}

// ---- Recherche.

/** One of ours, as someone types it: in any case, with its hyphen or without. */
const OURS = /^([A-Z0-9]{4})-?([A-Z0-9]{4})$/u;
const oursIn = (typed: string): string | null => {
  const [, first, second] = OURS.exec(typed.toUpperCase()) ?? [];
  return first === undefined || second === undefined ? null : `${first}-${second}`;
};

/**
 * S09 / Recherche (searchStudioPayments), by one whole reference: a payment's, its refund's, its order's, its buyer's
 * account's, or the partner's for any movement it named for the payment or its refund. The operator's turn is taken
 * first, in a transaction of its own (./read-limits.ts).
 */
export async function searchStudioPayments(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { reference } = request.body as { reference: string };
  const turn = await deps.sql.begin(async (tx) => {
    const operator = studioActor(request, "searchStudioPayments", await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    return takeRead(deps, tx, operator.userId, "payment_searches");
  });
  if ("refusal" in turn) return problem(reply, turn.refusal, "facts" in turn ? turn.facts : undefined);
  const ours = oursIn(reference);
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "searchStudioPayments", now);
    if ("refusal" in operator) return operator;
    const rows = await paymentRows(
      tx,
      // An array: found first, by their indexes, then read by their ids.
      tx`p.id = ANY (ARRAY(
           SELECT id FROM app.payment WHERE reference = ${ours} OR provider_reference = ${reference}
           UNION SELECT payment_id FROM app.payment_event WHERE provider_reference = ${reference}
           UNION SELECT y.id FROM app.payment y JOIN app.refund r ON r.debit_id = y.debit_id
                 WHERE r.reference = ${ours} OR r.provider_reference = ${reference}
                    OR r.id = ANY (ARRAY(SELECT refund_id FROM app.refund_event WHERE provider_reference = ${reference}))
           UNION SELECT y.id FROM app.payment y JOIN app.paid_order z ON z.id = y.order_id
                 WHERE z.reference = ${ours}
                    OR z.user_id = (SELECT a.id FROM app.app_user a WHERE a.reference = ${ours})))
         ORDER BY p.started_at DESC, p.id COLLATE "C" LIMIT ${SEARCH_LIMIT + 1}`,
      now,
    );
    await record(tx, request, operator.userId, "payment.search", null, now);
    return {
      value: {
        items: rows.slice(0, SEARCH_LIMIT).map((row) => ({
          id: row.id,
          reference: row.reference,
          simulated: row.simulated,
          state: row.state,
          ...(row.order === null
            ? {}
            : {
                kind: row.order.payment_model,
                amount_xof: row.order.due_now_xof,
                product_title: row.order.product.title,
                quantity: row.order.quantity,
                branch: branchOf(row.order),
                started_at: instantOf(row.started_us),
              }),
          ...received(row),
          ...refundStateOf(row.refunds),
          updated_at: instantOf(row.updated_us),
        })),
        more: rows.length > SEARCH_LIMIT,
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioPaymentSearchResult", answer.value);
}
