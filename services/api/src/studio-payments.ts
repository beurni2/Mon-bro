// Studio's payments (the contract's listStudioPaymentsToCheck, searchStudioPayments, getStudioPayment and
// checkStudioPayment, and the overview's « Finances »; S01, S09; spec §15, §19, §27, §32; T1, T7, T9, T13, T34, T41, T43,
// T56; docs/plans/stage-4-payment-reads.md). For finance and administration alone, and every read is in the audit trail:
// who and when, and for one payment, which. What was searched is never kept.
//
// The partner's word stands beside ours, each with its time. Its messages and answers as they came are never read here.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { audit } from "./command.ts";
import type { Deps } from "./deps.ts";
import {
  askAbout,
  canCheck,
  confirmedAt,
  instantOf,
  paymentRows,
  productOf,
  settlesSince,
  toSettle,
  us,
  type PaymentRow,
} from "./money/payment-reads.ts";
import { shareOf } from "./money/shares.ts";
import { takeRead } from "./read-limits.ts";
import { branchOf } from "./reservations.ts";
import { send } from "./respond.ts";
import { studioActor } from "./studio-verification.ts";
import { operatorOf } from "./support-cases.ts";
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

/** The last the partner said of it (the contract's PartnerWord). */
const wordOf = (row: PaymentRow) =>
  row.partner_status === null || row.partner_heard_us === null
    ? {}
    : {
        partner: {
          status: row.partner_status,
          heard_at: instantOf(row.partner_heard_us),
          ...(row.partner_effective_us === null ? {} : { effective_at: instantOf(row.partner_effective_us) }),
        },
      };
const received = ({ taken_xof: taken }: PaymentRow) => (taken === null ? {} : { received_xof: taken });

/** Its steps, the oldest first (the contract's MoneyEvent): what the partner said, never its message (T56). */
async function historyOf(tx: Tx, paymentId: string): Promise<Record<string, unknown>[]> {
  const rows = await tx<
    {
      kind: string;
      at_us: string;
      said: string | null;
      effective_us: string | null;
      amount_xof: number | null;
      by_operator: string | null;
      operator_name: string | null;
    }[]
  >`
    SELECT e.kind, ${us(tx, tx`e.at`)} AS at_us, e.said, ${us(tx, tx`e.effective_at`)} AS effective_us,
           e.amount_xof::float8 AS amount_xof, e.by_operator, u.display_name AS operator_name
    FROM app.payment_event e LEFT JOIN app.app_user u ON u.id = e.by_operator
    WHERE e.payment_id = ${paymentId} ORDER BY e.seq
  `;
  return rows.map((row) => ({
    kind: row.kind,
    at: instantOf(row.at_us),
    ...(row.said === null ? {} : { said: row.said }),
    ...(row.effective_us === null ? {} : { effective_at: instantOf(row.effective_us) }),
    ...(row.amount_xof === null ? {} : { amount_xof: row.amount_xof }),
    ...(row.by_operator === null ? {} : { by: operatorOf(row.by_operator, row.operator_name) }),
  }));
}

/** One payment as finance reads it (the contract's StudioPayment). */
async function studioPayment(tx: Tx, deps: Pick<Deps, "storage">, row: PaymentRow, now: ServerNow) {
  const { order } = row;
  const check = checkOf(row);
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
          order: {
            id: order.order_id,
            reference: order.order_reference,
            state: order.order_state,
            for: productOf(order, deps),
            maximum_price_xof: order.maximum_xof,
            ...(order.final_price_xof === null ? {} : { final_price_xof: order.final_price_xof }),
            ...(order.handed_over_us === null ? {} : { collected_at: instantOf(order.handed_over_us) }),
            share: await shareOf(tx, order, now),
          },
        }),
    state: row.state,
    simulated: row.simulated,
    currency: "XOF",
    ...received(row),
    ...(row.network === null ? {} : { network: row.network }),
    ...wordOf(row),
    has_place: row.has_place,
    ...(row.repeats === null ? {} : { repeats: row.repeats }),
    // No refund has a record of its own yet (`api/st4-refunds`): the sums are the journal's.
    refunds: [],
    confirmed_back_xof: row.back_xof,
    refund_owed_xof: row.owed_xof,
    ...(row.state === "reversed" ? { taken_back_xof: row.taken_back_xof } : {}),
    ...(check === null ? {} : { check }),
    history: await historyOf(tx, row.id),
    can_check: canCheck(row),
    ...confirmedAt(row),
    ...(row.reversed_us === null ? {} : { reversed_at: instantOf(row.reversed_us) }),
    updated_at: instantOf(row.updated_us),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/**
 * One payment at one instant, or none. What each change of it locks first, its order or a debit without one (ADR-077),
 * stays still while its rows are read one after the other, and the clock is read after (T1).
 */
async function readOne(tx: Tx, deps: Pick<Deps, "clock" | "storage">, paymentId: string) {
  const [its] = await tx<{ order_id: string | null; debit_id: string | null }[]>`
    SELECT order_id, debit_id FROM app.payment WHERE id = ${paymentId}
  `;
  if (its === undefined) return undefined;
  if (its.order_id === null) await tx`SELECT 1 FROM app.debit WHERE id = ${its.debit_id} FOR SHARE`;
  else await tx`SELECT 1 FROM app.paid_order WHERE id = ${its.order_id} FOR SHARE`;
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
  const query = request.query as { cursor?: string; limit?: number };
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
    const rows = await paymentRows(
      tx,
      tx`${toSettle(tx, at)} AND ${after}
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

/** « Finances » in À traiter (getStudioOverview; S01): what waits for someone here. None without a partner. */
export async function financeWork(tx: Tx, deps: Pick<Deps, "partner">): Promise<Record<string, unknown> | undefined> {
  if (deps.partner === undefined) return undefined;
  const [counted] = await tx<{ payments: number }[]>`
    SELECT count(*)::int4 AS payments FROM app.payment WHERE trouble IS NOT NULL
  `;
  return { payments_to_check: counted?.payments ?? 0, refunds_to_check: 0, simulated: deps.partner.simulated };
}

// ---- Recherche.

/** One of ours, as someone types it: in any case, with its hyphen or without. */
const OURS = /^([A-Z0-9]{4})-?([A-Z0-9]{4})$/u;
const oursIn = (typed: string): string | null => {
  const [, first, second] = OURS.exec(typed.toUpperCase()) ?? [];
  return first === undefined || second === undefined ? null : `${first}-${second}`;
};

/**
 * S09 / Recherche (searchStudioPayments), by one whole reference: a payment's, its order's, its buyer's account's, or the
 * partner's for any movement it named for the payment. The operator's turn is taken first, in a transaction of its own
 * (./read-limits.ts).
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
                branch: branchOf(row.order),
                started_at: instantOf(row.started_us),
              }),
          ...received(row),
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
