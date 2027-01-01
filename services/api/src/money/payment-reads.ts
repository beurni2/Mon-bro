// A payment as it's read (the contract's listMyPayments, getPaymentAttempt and checkPaymentAttempt; B28; spec §11, §15,
// §27; T1, T6, T7, T9, T34, T38, T41, T44; FQ25; docs/plans/stage-4-payment-reads.md). Its state is worked out at each
// read: one the partner hasn't answered in ten minutes reads as to be verified, whatever the worker has done (T55).
//
// Its buyer reads what it's for, what was taken, what goes back and what's left to pay at the shop, by our references
// alone. The partner's, its words, and whose each franc is are Studio's (../studio-payments.ts), on the same row.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "../answers.ts";
import { variantCard, versionNumbered, type VersionJson } from "../catalog-entries.ts";
import type { Deps } from "../deps.ts";
import { allowed, type Refused } from "../pro.ts";
import { branchOf } from "../reservations.ts";
import { send } from "../respond.ts";
import { aboutShop, SHOP_PROBLEMS, type ShopProblem } from "../shop-side.ts";
import type { ServerNow } from "../time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "../time/instants.ts";
import type { PartnerAdapter } from "./partner.ts";
import type { PaidOrderState } from "./paid-orders.ts";
import type { PartnerReply } from "./partner-talk.ts";
import { askPartner, type Asker } from "./payment-jobs.ts";
import { partnerIsAskedOf, type PartnerStatus, type PaymentState, type StoredTrouble } from "./payments.ts";
import {
  caseAbout,
  caseAboutForStudio,
  differenceAbout,
  instantOf,
  recoveryAbout,
  us,
  type CaseAbout,
  type CaseShown,
  type Sql,
} from "./reads.ts";
import {
  buyersRefund,
  moneyOf,
  refundAwaits,
  refundsOfDebit,
  refundStateOf,
  type BuyersRefund,
} from "./refund-reads.ts";
import { shareOf } from "./shares.ts";

type Tx = postgres.TransactionSql;

const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };
const ID = /^[A-Za-z0-9_-]{1,64}$/u;

/** How long a payment waits for its outcome before it reads as to be verified (FQ25). */
const ANSWERED_WITHIN = "10 minutes";

/** When the partner's time to answer `p` is over. */
const answerDue = (tx: Tx) => tx`(p.started_at + ${ANSWERED_WITHIN}::interval)`;
/** The state `p` reads as at `at` (T1). */
const readState = (tx: Tx, at: string) =>
  tx`(CASE WHEN p.state = 'pending' AND ${answerDue(tx)} <= ${at} THEN 'to_verify' ELSE p.state END)`;
/** Whether something about `p` is to be settled at `at`: nothing came in time, or what came is in doubt. */
export const toSettle = (tx: Tx, at: string) =>
  tx`(p.trouble IS NOT NULL OR (p.state = 'pending' AND ${answerDue(tx)} <= ${at}))`;
/** Since when. */
export const settlesSince = (tx: Tx) => tx`coalesce(p.trouble_since, ${answerDue(tx)})`;
/** The case about it, for its buyer: one goes on too while the refund it decided waits for its shop's money (FQ128). */
const caseForBuyer = (tx: Tx) =>
  caseAbout(
    tx,
    tx`p.id`,
    tx`(c.state = 'resolved' AND NOT EXISTS (
          SELECT 1 FROM app.shop_debt s JOIN app.refund r ON r.waits_for = s.id
          WHERE s.decided_case_id = c.id AND ${refundAwaits(tx)}))`,
  );

/** What a payment's order says of it. All null for a debit nobody asked for. */
export interface OrderRow {
  readonly order_id: string;
  readonly order_reference: string;
  readonly order_state: PaidOrderState;
  readonly payment_model: "deposit" | "full";
  readonly maximum_xof: number;
  readonly due_now_xof: number;
  readonly buyer_fees_xof: number;
  readonly final_price_xof: number | null;
  readonly paid_by: string | null;
  readonly handed_over_us: string | null;
  readonly account_reference: string;
  readonly variant_id: string;
  readonly catalog_version: number;
  readonly condition: "new" | "used";
  /** How many pieces its place in a plan is for; one for any other. */
  readonly quantity: number;
  readonly branch_id: string;
  readonly merchant_id: string;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  /** The Plan d'offre it's a place in; null for one the script `money` made. */
  readonly campaign_id: string | null;
  /** The purchase that place became, once its plan has succeeded with it. */
  readonly purchase_id: string | null;
  readonly product: VersionJson;
}
/** A payment, as of a moment. */
export interface PaymentRow {
  readonly id: string;
  readonly reference: string;
  readonly simulated: boolean;
  /** As it reads at that moment. */
  readonly state: PaymentState;
  readonly trouble: StoredTrouble | "no_answer" | null;
  readonly since_us: string | null;
  readonly repeats: string | null;
  readonly started_us: string;
  readonly network: string | null;
  /** Where its buyer pays, while their place is held and the payment is pending: theirs alone, never Studio's (T9). */
  readonly pay_url: string | null;
  /** Whether it's its order's payment (T35). */
  readonly has_place: boolean;
  /** Its order rests on what it took, which nobody has given back: also while the partner's answers about it disagree. */
  readonly pays_its_order: boolean;
  /** A dispute about it was decided for its buyer: nothing's left to report about its shop (FQ128). */
  readonly given_back: boolean;
  /** What the partner took, fees included, and when it says so. */
  readonly taken_xof: number | null;
  /** The partner took it for another shop than its order's, or for one it doesn't name (F13). */
  readonly for_another_shop: boolean;
  readonly taken_us: string | null;
  readonly reversed_us: string | null;
  /** What our journal says of that money: given back on the partner's word, still owed back, and taken back by it. */
  readonly back_xof: number;
  readonly owed_xof: number;
  readonly taken_back_xof: number;
  /** Its refunds, but one that another replaced, the oldest first. */
  readonly refunds: readonly BuyersRefund[];
  readonly provider_reference: string | null;
  readonly partner_status: PartnerStatus | null;
  readonly partner_heard_us: string | null;
  readonly partner_effective_us: string | null;
  /** Whether asking the partner may still say more, about it or another debit of the same instruction. */
  readonly partner_asked: boolean;
  /** What its buyer paid at the shop, once handed over. */
  readonly at_counter_xof: number | null;
  /** Whether its buyer may have been to the shop for it: handed over, or its plan's pickup days have begun. */
  readonly pickup_began: boolean;
  /** Its buyer's case about it. */
  readonly about: CaseAbout | null;
  /** As Studio reads it: a shop's appeal waits there. */
  readonly about_for_studio: CaseAbout | null;
  /** The case about its money to get back, Studio's alone (T9). */
  readonly recovery: CaseShown | null;
  /** The difference with the partner about it, or a refund of it, Studio's alone. */
  readonly difference: CaseShown | null;
  readonly updated_us: string;
  readonly order: OrderRow | null;
}

type Joined = Omit<PaymentRow, "order"> & (OrderRow | { readonly order_id: null });

/**
 * The payments `rest` selects (a fragment after `WHERE`, on `p`, its order `o` and its debit `d`, with its order and
 * limit), as they read at `now`.
 */
export async function paymentRows(tx: Tx, rest: Sql, now: ServerNow): Promise<PaymentRow[]> {
  const at = pgInstant(now.epochMicroseconds);
  const rows = await tx<Joined[]>`
    SELECT p.id, p.reference, p.simulated, ${readState(tx, at)} AS state,
           CASE WHEN ${toSettle(tx, at)} THEN coalesce(p.trouble, 'no_answer') END AS trouble,
           CASE WHEN ${toSettle(tx, at)} THEN ${us(tx, settlesSince(tx))} END AS since_us,
           p.repeats, ${us(tx, tx`p.started_at`)} AS started_us, p.network,
           CASE WHEN p.state = 'pending' AND joined.ended_at IS NULL
                 AND NOT EXISTS (SELECT 1 FROM app.campaign_end e WHERE e.campaign_id = plan.id)
                 AND ${at} < least(joined.held_until, plan.closes_at) THEN p.pay_url END AS pay_url,
           p.state = 'confirmed' AND o.paid_by IS NOT DISTINCT FROM p.debit_id AS has_place,
           coalesce(p.state IN ('confirmed', 'to_verify') AND o.paid_by = p.debit_id, false) AS pays_its_order,
           EXISTS (SELECT 1 FROM app.support_case g WHERE g.payment_id = p.id AND g.decision = 'given_back') AS given_back,
           d.taken_xof::float8 AS taken_xof, p.for_another_shop, ${us(tx, tx`d.taken_at`)} AS taken_us,
           ${us(tx, tx`p.reversed_at`)} AS reversed_us,
           held.back AS back_xof, held.owed AS owed_xof, held.taken_back AS taken_back_xof, given.refunds,
           p.provider_reference, p.partner_status, ${us(tx, tx`p.partner_heard_at`)} AS partner_heard_us,
           ${us(tx, tx`p.partner_effective_at`)} AS partner_effective_us, ${us(tx, tx`p.updated_at`)} AS updated_us,
           EXISTS (SELECT 1 FROM app.payment w WHERE w.order_id = p.order_id
                   AND coalesce(w.repeats, w.id) = coalesce(p.repeats, p.id) AND ${partnerIsAskedOf(tx)}) AS partner_asked,
           CASE WHEN o.handed_over_at IS NOT NULL AND o.paid_by = p.debit_id
                THEN greatest(o.final_price_xof - o.due_now_xof, 0) END::float8 AS at_counter_xof,
           (plan.id IS NULL OR o.handed_over_at IS NOT NULL OR plan.pickup_from <= ${at}) AS pickup_began,
           ${caseForBuyer(tx)} AS about, ${caseAboutForStudio(tx, tx`p.id`)} AS about_for_studio,
           ${recoveryAbout(tx, tx`p.id`)} AS recovery,
           ${differenceAbout(
             tx,
             tx`f.payment_id = p.id`,
             // The one whose money may be given back.
             tx`f.movement = 'payment' AND f.provider_reference IS NOT DISTINCT FROM p.provider_reference`,
           )} AS difference,
           o.id AS order_id, o.reference AS order_reference, o.state AS order_state, o.payment_model,
           o.maximum_xof::int4 AS maximum_xof, o.due_now_xof::int4 AS due_now_xof,
           o.buyer_fees_xof::int4 AS buyer_fees_xof, o.final_price_xof::int4 AS final_price_xof, o.paid_by,
           ${us(tx, tx`o.handed_over_at`)} AS handed_over_us, u.reference AS account_reference,
           o.variant_id, o.catalog_version, o.condition, o.branch_id, b.merchant_id, o.branch_name, o.zone_id,
           o.zone_name, joined.campaign_id, COALESCE(joined.quantity, 1) AS quantity, bought.id AS purchase_id, accepted.version AS product
    FROM app.payment p
    LEFT JOIN app.debit d ON d.id = p.debit_id
    LEFT JOIN app.paid_order o ON o.id = p.order_id
    LEFT JOIN app.participation joined ON joined.order_id = o.id
    LEFT JOIN app.campaign plan ON plan.id = joined.campaign_id
    LEFT JOIN app.reservation kept ON kept.participation_id = joined.id
    LEFT JOIN app.purchase bought ON bought.reservation_id = kept.id
    LEFT JOIN app.app_user u ON u.id = o.user_id
    LEFT JOIN app.branch b ON b.id = o.branch_id
    LEFT JOIN LATERAL (${versionNumbered(tx, tx`o.variant_id`, tx`o.catalog_version`)}) accepted ON true
    CROSS JOIN LATERAL (${moneyOf(tx, tx`p.debit_id`)}) held
    CROSS JOIN LATERAL (${refundsOfDebit(tx, tx`p.debit_id`, at)}) given
    WHERE ${rest}
  `;
  return rows.map((row) => ({ ...row, order: row.order_id === null ? null : row }));
}

/** What an order is for, as it was accepted (the contract's PaymentProduct; T59, T72). */
export const productOf = (order: OrderRow, deps: Pick<Deps, "storage">) => ({
  variant: variantCard(order.variant_id, order.product, deps.storage),
  catalog_version: order.catalog_version,
  condition: order.condition,
  quantity: order.quantity,
  branch: branchOf(order),
});

/** Whether « Vérifier le statut » is offered: its outcome isn't known, and the partner may still say it. */
export const canCheck = ({ state, partner_asked: asked }: PaymentRow): boolean =>
  asked && (state === "pending" || state === "to_verify");
/** When the partner says the money was taken: said once the payment is confirmed. */
export const confirmedAt = ({ state, taken_us: at }: PaymentRow) =>
  (state === "confirmed" || state === "reversed") && at !== null ? { confirmed_at: instantOf(at) } : {};

// ---- For Studio.

/** The order a payment is for, with its shop's share (the contract's StudioPaidOrder). */
export const studioOrder = async (tx: Tx, deps: Pick<Deps, "storage">, order: OrderRow, now: ServerNow) => ({
  id: order.order_id,
  reference: order.order_reference,
  state: order.order_state,
  for: productOf(order, deps),
  ...(order.campaign_id === null ? {} : { campaign_id: order.campaign_id }),
  maximum_price_xof: order.maximum_xof,
  ...(order.final_price_xof === null ? {} : { final_price_xof: order.final_price_xof }),
  ...(order.handed_over_us === null ? {} : { collected_at: instantOf(order.handed_over_us) }),
  share: await shareOf(tx, order.order_id, now),
});

/**
 * Holds still what each change of a payment locks first, its order or a debit without one (ADR-077), while its rows are
 * read one after the other. False when there's no such payment.
 */
export async function holdStill(tx: Tx, paymentId: string): Promise<boolean> {
  const [its] = await tx<{ order_id: string | null; debit_id: string | null }[]>`
    SELECT order_id, debit_id FROM app.payment WHERE id = ${paymentId}
  `;
  if (its === undefined) return false;
  if (its.order_id === null) await tx`SELECT 1 FROM app.debit WHERE id = ${its.debit_id} FOR SHARE`;
  else await tx`SELECT 1 FROM app.paid_order WHERE id = ${its.order_id} FOR SHARE`;
  return true;
}

// ---- For its buyer.

/** What `listMyPayments` and `getPaymentAttempt` both say. */
const mine = (row: PaymentRow, order: OrderRow, deps: Pick<Deps, "storage">) => ({
  id: row.id,
  reference: row.reference,
  kind: order.payment_model,
  state: row.state,
  simulated: row.simulated,
  currency: "XOF",
  for: productOf(order, deps),
  ...(row.network === null ? {} : { network: row.network }),
  amount_xof: order.due_now_xof,
  fees_xof: order.buyer_fees_xof,
  has_place: row.has_place,
  started_at: instantOf(row.started_us),
  ...confirmedAt(row),
  refunded_xof: row.back_xof,
  refund_owed_xof: row.owed_xof,
});

/** What's left to pay at the shop, while the order waits to be collected (spec §13). */
function pickupBalance(row: PaymentRow, order: OrderRow): { readonly pickup_balance_xof?: number } {
  if (!row.has_place || order.order_state !== "successful" || order.final_price_xof === null) return {};
  if (order.handed_over_us !== null) return {};
  return { pickup_balance_xof: order.payment_model === "full" ? 0 : order.final_price_xof - order.due_now_xof };
}

/** The contract's PaymentProblem. */
export type PaymentProblem = "not_confirmed" | "refund_missing" | "other" | ShopProblem;

/** The payment's case that goes on, or none. */
const openCase = ({ about }: PaymentRow) => (about === null || about.resolved ? null : about);

/** What only someone who has seen the product can say of it. */
const OF_THE_PRODUCT: readonly PaymentProblem[] = ["defective", "different"];

/**
 * What its buyer may report of a payment as it reads now, the likeliest first (the contract's Payment.problems;
 * docs/plans/stage-4-disputes.md section 4): what its page offers, and what opening a case accepts. While a case about it
 * goes on, nothing more, but for a problem with the shop beside a case about something else: it alone holds that sale's
 * money (T42; FQ130). Before the pickup days, nothing of the product itself: nobody has seen it yet.
 */
export function problemsOf(row: PaymentRow): PaymentProblem[] {
  const goesOn = row.order?.order_state === "open" || row.order?.order_state === "successful";
  const withShop =
    row.pays_its_order && goesOn && !row.given_back
      ? SHOP_PROBLEMS.filter((one) => row.pickup_began || !OF_THE_PRODUCT.includes(one))
      : [];
  const open = openCase(row);
  if (open !== null) return aboutShop(open.problem) ? [] : [...withShop];
  return [
    ...(row.state === "to_verify" || row.state === "failed" ? (["not_confirmed"] as const) : []),
    ...(row.owed_xof > 0 ? (["refund_missing"] as const) : []),
    ...withShop,
    "other",
  ];
}

/** One payment for its buyer (the contract's Payment). */
async function myPayment(tx: Tx, deps: Pick<Deps, "storage">, paymentId: string, now: ServerNow) {
  const [row] = await paymentRows(tx, tx`p.id = ${paymentId}`, now);
  if (row === undefined || row.order === null) throw new Error("payment-reads: a payment of an order went missing");
  const { order } = row;
  const caseId = openCase(row)?.id;
  return {
    ...mine(row, order, deps),
    ...(row.taken_xof === null ? {} : { received_xof: row.taken_xof }),
    ...(order.final_price_xof === null ? {} : { final_price_xof: order.final_price_xof }),
    ...pickupBalance(row, order),
    refunds: row.refunds.map(buyersRefund),
    problems: problemsOf(row),
    ...(caseId === undefined ? {} : { case_id: caseId }),
    ...(order.campaign_id === null ? {} : { campaign_id: order.campaign_id }),
    ...(order.purchase_id === null ? {} : { purchase_id: order.purchase_id }),
    ...(row.pay_url === null ? {} : { pay_url: row.pay_url }),
    can_check: canCheck(row),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/** The policy on a payment (`payment.own`): its order's buyer alone; to anyone else it's missing, and so is a debit nobody asked for (T7). */
async function mayOwn(deps: Deps, tx: Tx, request: FastifyRequest, paymentId: string) {
  const [owner] = await tx<{ buyer_id: string }[]>`
    SELECT o.user_id AS buyer_id FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id WHERE p.id = ${paymentId}
  `;
  if (owner === undefined) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : NOT_FOUND;
  }
  return allowed(deps, tx, request, { action: "payment.own", buyerId: owner.buyer_id }, false);
}

/** Mes paiements (listMyPayments; B28): the last started first, then id, each as it reads now (T1). */
export async function listMyPayments(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const query = request.query as { state?: PaymentState[]; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const own = tx`o.user_id = ${who.person.userId}`;
    let after = tx`true`;
    if (query.cursor !== undefined) {
      const [from] = ID.test(query.cursor)
        ? await tx<{ started_us: string }[]>`
            SELECT ${us(tx, tx`p.started_at`)} AS started_us
            FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id WHERE p.id = ${query.cursor} AND ${own}`
        : [];
      if (from === undefined) return { invalid: "cursor" };
      const started = pgInstant(fromMicros(from.started_us) ?? 0n);
      after = tx`(p.started_at < ${started} OR (p.started_at = ${started} AND p.id COLLATE "C" > ${query.cursor}))`;
    }
    const at = pgInstant(who.now.epochMicroseconds);
    const rows = await paymentRows(
      tx,
      tx`${own} AND ${query.state === undefined ? tx`true` : tx`${readState(tx, at)} = ANY (${query.state})`}
         AND ${after} ORDER BY p.started_at DESC, p.id COLLATE "C" LIMIT ${limit + 1}`,
      who.now,
    );
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.flatMap((row) =>
          row.order === null ? [] : [{ ...mine(row, row.order, deps), ...refundStateOf(row.refunds) }],
        ),
        ...(last === undefined ? {} : { next_cursor: last.id }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "self", "PaymentPage", answer.page);
}

/** One payment (getPaymentAttempt; B28), for its buyer. */
export async function getPaymentAttempt(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { payment_id: paymentId } = request.params as { payment_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayOwn(deps, tx, request, paymentId);
    return "refusal" in who ? who : { value: await myPayment(tx, deps, paymentId, who.now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "Payment", answer.value);
}

/**
 * « Vérifier le statut » (checkPaymentAttempt; B28): the partner is asked about this same payment, with no transaction
 * open (T24), then the buyer reads it as it is. It never starts another (T33, T41).
 */
export async function checkPaymentAttempt(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { payment_id: paymentId } = request.params as { payment_id: string };
  const may = await deps.sql.begin((tx) => mayOwn(deps, tx, request, paymentId));
  if ("refusal" in may) return problem(reply, may.refusal, may.facts);
  const said = await askAbout(deps, paymentId, "buyer");
  const payment = await deps.sql.begin(async (tx) => myPayment(tx, deps, paymentId, await deps.clock.sample(tx)));
  return send(reply, 200, "self", "PaymentCheck", { reply: said, payment });
}

/**
 * Asks about a payment for a person. A second debit is asked about by the payment it repeats, whose reference it came
 * under; one that nobody asked for has nothing to be asked by. A partner this server doesn't have gives no answer.
 */
export async function askAbout(deps: Deps, paymentId: string, asker: Exclude<Asker, "worker">): Promise<PartnerReply> {
  const [asked] = await deps.sql.begin(
    (tx) => tx<{ id: string; order_id: string | null; provider: string; environment: string }[]>`
      SELECT coalesce(repeats, id) AS id, order_id, provider, environment FROM app.payment WHERE id = ${paymentId}
    `,
  );
  if (asked === undefined) throw new Error("payment-reads: the payment to ask about went missing");
  if (asked.order_id === null) return "nothing_to_ask";
  const { partner } = deps;
  const its = ({ provider, environment }: PartnerAdapter) =>
    provider === asked.provider && environment === asked.environment;
  return partner !== undefined && its(partner) ? askPartner(deps, partner, asked.id, asker) : "unreachable";
}
