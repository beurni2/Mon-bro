// A shop's money, as it reads it (the contract's getBranchFinances, listBranchBlockedSales, listBranchPayouts and
// getBranchPayout; M18; spec §16, §18; T1, T7, T9, T13, T20, T32, T34, T38, T42; FQ71, FQ125, FQ129;
// docs/plans/stage-4-shop-finances.md): what the partner holds for one branch, why some of it is blocked, and its
// payouts, for its owner and its finance role. The sums are the ones Studio reads (./money/payout-reads.ts); never the
// customer, their payment, the partner's references nor who at Mon Bro acted. Nothing here moves money (T43).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person } from "./authz/actor.ts";
import { decide, type BranchFacts } from "./authz/decide.ts";
import type { Deps } from "./deps.ts";
import {
  branchSums,
  heldSaleRows,
  payoutPage,
  payoutRows,
  placeOf,
  type BranchMoney,
  type PayoutRow,
} from "./money/payout-reads.ts";
import { payoutStateAt, type PayoutState } from "./money/payouts.ts";
import { instantOf } from "./money/reads.ts";
import { refundAwaits, refundOwed } from "./money/refund-reads.ts";
import { reasonsOf, saidToOthers, shopHolds, type HoldReason } from "./money/shares.ts";
import { branchDebt, debtColumns, type OwedRow } from "./money/shop-debts.ts";
import { allowed, branchFacts, type Refused } from "./pro.ts";
import { readBranchRef } from "./reservations.ts";
import { send } from "./respond.ts";
import { sideHolds } from "./side-state.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

interface AtBranch {
  readonly person: Person;
  readonly now: ServerNow;
  readonly branch: BranchFacts;
}

/** Whoever holds `view_settlements` at the branch: its other staff are refused, and to anyone else it isn't there (T7, T20). */
async function mayRead(deps: Deps, tx: Tx, request: FastifyRequest, branchId: string): Promise<AtBranch | Refused> {
  const branch = await branchFacts(tx, branchId);
  if (branch === null) {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : { refusal: "NOT_FOUND" };
  }
  const settlements = { action: "branch.capability", branch, capability: "view_settlements" } as const;
  const who = await allowed(deps, tx, request, settlements, false);
  return "refusal" in who ? who : { ...who, branch };
}

/**
 * What « Argent de la boutique » says of a branch at `now` (the contract's BranchFinances): every sum at one instant, in
 * one statement, so a sale whose payout is received meanwhile is counted once. What it has to give back stands apart,
 * each sum with its reference (FQ128). Whoever calls it has checked its reader first (T6).
 */
export async function financesOf(
  tx: Tx,
  { id: branchId, merchantId }: BranchFacts,
  partner: Deps["partner"],
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const at = tx`${pgInstant(now.epochMicroseconds)}::timestamptz`;
  // What holds every sale: the account, as the partner that would hold their money knows it (T44), and the shop.
  const { provider = null, environment = null } = partner ?? {};
  const of = {
    merchant: tx`${merchantId}`,
    branch: tx`${branchId}`,
    provider: tx`${provider}::text`,
    environment: tx`${environment}::text`,
  };
  const [sums] = await tx<
    (BranchMoney & {
      readonly paid_out_xof: number;
      readonly undecided_xof: number;
      readonly to_give_back_xof: number;
      readonly owes: readonly OwedRow[];
      readonly wide: readonly HoldReason[];
    })[]
  >`
      SELECT there.*,
             (SELECT coalesce(sum(p.amount_xof), 0)::float8 FROM app.payout p
              WHERE p.branch_id = ${branchId} AND ${payoutStateAt(tx, at)} = 'paid') AS paid_out_xof,
             (SELECT coalesce(sum(app.journal_change(l.account, l.side, l.amount_xof)), 0)::float8
              FROM app.paid_order o
              JOIN app.journal_entry j ON j.debit_id = o.paid_by JOIN app.journal_line l ON l.entry_id = j.id
              WHERE o.branch_id = ${branchId} AND o.state = 'open' AND l.account = 'customer_funds_pending') AS undecided_xof,
             (SELECT coalesce(sum(r.amount_xof), 0)::float8
              FROM app.paid_order o JOIN app.debit d ON d.order_id = o.id JOIN app.refund r ON r.debit_id = d.id
              WHERE o.branch_id = ${branchId} AND ${refundOwed(tx)} AND NOT ${refundAwaits(tx)}) AS to_give_back_xof,
             (SELECT coalesce(json_agg(its ORDER BY its.owed_since, its.id), '[]'::json)
              FROM (SELECT s.id, s.owed_since, ${debtColumns(tx)}, o.reference AS sale_reference
                    FROM app.paid_order o JOIN app.debit d ON d.order_id = o.id JOIN app.shop_debt s ON s.debit_id = d.id
                    WHERE o.branch_id = ${branchId}) its WHERE its.left_xof > 0) AS owes,
             ARRAY(SELECT hold.reason FROM (${shopHolds(tx, of, at)}) hold (reason, since, until, id, reference)) AS wide
      FROM (${branchSums(tx, branchId, partner, now)}) there
    `;
  if (sums === undefined) throw new Error("branch-money: a sum without a row");
  const { wide, owes, ...money } = sums;
  return {
    branch: await readBranchRef(tx, branchId),
    currency: "XOF",
    ...money,
    blocked_for_all: wide.filter((reason) => reason !== "account_not_verified" || partner !== undefined).sort(),
    to_return_xof: owes.reduce((all, { left_xof: left }) => all + left, 0),
    debts: owes.map(branchDebt),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/** « Argent de la boutique » (getBranchFinances; M18). */
export async function getBranchFinances(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayRead(deps, tx, request, branchId);
    return "refusal" in who ? who : { value: await financesOf(tx, who.branch, deps.partner, who.now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "branch", "BranchFinances", answer.value);
}

// ---- What's blocked.

/**
 * « Voir le dossier »: the shop's case about each of these sales, until it's resolved. Of several, the one that blocks it: a
 * customer's report that holds nothing comes last (FQ145).
 */
async function openCases(tx: Tx, orderIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
  const rows = await tx<{ id: string; order_id: string }[]>`
    SELECT DISTINCT ON (b.order_id) b.id, b.order_id FROM app.branch_case b
    WHERE b.order_id = ANY (${[...orderIds]}) AND b.state <> 'resolved'
    ORDER BY b.order_id, b.kind = 'dispute' AND NOT ${sideHolds(tx)},
             pg_catalog.array_position(ARRAY['dispute', 'payment_taken_back', 'sale', 'not_collected'], b.kind),
             b.opened_at, b.id COLLATE "C"
  `;
  return new Map(rows.map(({ id, order_id: order }) => [order, id]));
}

/**
 * « Bloqué » (listBranchBlockedSales; M18; T42): the sales `blocked_xof` adds up, the oldest blocked first, then id, each
 * with every reason. One whose payment was taken back isn't there: nothing of it is left at the partner, and the shop has
 * its case.
 */
export async function listBranchBlockedSales(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const query = request.query as { cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayRead(deps, tx, request, branchId);
    if ("refusal" in who) return who;
    const after = query.cursor === undefined ? undefined : placeOf(query.cursor);
    if (query.cursor !== undefined && after === undefined) return { invalid: "cursor" };
    const rows = await heldSaleRows(tx, { branchId, state: "held", there: true, after, limit: limit + 1 }, who.now);
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    // Whoever may open a case about a sale alone (M19): a finance role reads why, and has no way in (FQ71).
    const opens = decide(who.person, { action: "branch.case", branch: who.branch, kind: "sale" }, who.now).allowed;
    const cases = opens
      ? await openCases(
          tx,
          shown.map(({ order_id: id }) => id),
        )
      : new Map<string, string>();
    return {
      page: {
        items: shown.map((row) => {
          const about = cases.get(row.order_id);
          return {
            sale_id: row.order_id,
            reference: row.reference,
            simulated: row.simulated,
            product_title: row.product_title,
            quantity: row.quantity,
            amount_xof: row.there_xof,
            ...(row.collected_us === null ? {} : { collected_at: instantOf(row.collected_us) }),
            reasons: saidToOthers(reasonsOf([...row.own_holds, ...row.shop_holds])),
            blocked_since: instantOf(row.since_us),
            ...(about === undefined ? {} : { case_id: about }),
          };
        }),
        ...(last === undefined ? {} : { next_cursor: `${last.since_us}.${last.order_id}` }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "branch", "BranchBlockedSalePage", answer.page);
}

// ---- Its payouts.

/** A payout as its shop reads it (the contract's BranchPayoutSummary). */
const payoutOf = (row: PayoutRow) => ({
  id: row.id,
  reference: row.reference,
  simulated: row.simulated,
  state: row.state,
  amount_xof: row.amount_xof,
  // None is taken out before the partner's contract sets one (spec §40; FQ21).
  fees_xof: 0,
  sales: row.sales,
  network: row.network,
  number_suffix: row.number_suffix,
  prepared_at: instantOf(row.prepared_us),
  ...(row.sent_us === null ? {} : { sent_at: instantOf(row.sent_us) }),
  ...(row.state === "paid" && row.paid_us !== null ? { paid_at: instantOf(row.paid_us) } : {}),
});

/** The branch's payouts (listBranchPayouts; M18): the last prepared first, then id; those of the states asked. */
export async function listBranchPayouts(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const query = request.query as { state?: PayoutState[]; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayRead(deps, tx, request, branchId);
    if ("refusal" in who) return who;
    const after = query.cursor === undefined ? undefined : placeOf(query.cursor);
    if (query.cursor !== undefined && after === undefined) return { invalid: "cursor" };
    const rows = await payoutPage(tx, { branchId, states: query.state, after, limit: limit + 1 }, who.now);
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map(payoutOf),
        ...(last === undefined ? {} : { next_cursor: `${last.prepared_us}.${last.id}` }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "branch", "BranchPayoutPage", answer.page);
}

/** One of them, with its sales (getBranchPayout; M18): another branch's is missing, whoever asks (T20). */
export async function getBranchPayout(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId, payout_id: payoutId } = request.params as { branch_id: string; payout_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const first = await mayRead(deps, tx, request, branchId);
    if ("refusal" in first) return first;
    // It stays still while it's read, and the clock is read after (T1).
    await tx`SELECT 1 FROM app.payout WHERE id = ${payoutId} AND branch_id = ${branchId} FOR SHARE`;
    const who = await mayRead(deps, tx, request, branchId);
    if ("refusal" in who) return who;
    const [row] = await payoutRows(tx, tx`p.id = ${payoutId} AND p.branch_id = ${branchId}`, who.now, true);
    if (row === undefined) return { refusal: "NOT_FOUND" as const };
    const [about] = await tx<{ id: string }[]>`
      SELECT id FROM app.branch_case WHERE payout_id = ${payoutId} AND state <> 'resolved'
    `;
    return {
      value: {
        ...payoutOf(row),
        currency: "XOF",
        lines: row.lines.map((line) => ({
          sale_id: line.order_id,
          reference: line.reference,
          product_title: line.product_title,
          quantity: line.quantity,
          amount_xof: line.amount_xof,
          collected_at: instantOf(line.collected_us),
        })),
        ...(about === undefined ? {} : { case_id: about.id }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, "facts" in answer ? answer.facts : undefined);
  return send(reply, 200, "branch", "BranchPayout", answer.value);
}
