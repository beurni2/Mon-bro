// Studio's payouts to shops (the contract's listStudioPayouts, getStudioPayout, listStudioHeldSales,
// previewStudioPayouts, sendStudioPayouts and reconcileStudioPayout; S11; spec §16, §19, §27, §30, §32; T1, T7, T9, T13,
// T24, T34, T38, T41, T42, T43, T54; F14, F16; FQ124; ADR-077; docs/plans/stage-4-settlements.md sections 4 and 7). For
// finance and administration alone, every read, question and sending in the audit trail.
//
// Nobody types a sum, chooses an account or releases a sale that's held. An operator reads once more what each shop would
// receive, then sends exactly that, or nothing.

import { createHash } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import {
  audit,
  idempotencyKey,
  requestHash,
  runCommand,
  type Outcome,
  type Receipt,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { jobDue } from "./jobs.ts";
import type { PartnerReply } from "./money/partner-talk.ts";
import type { Partner } from "./money/payments.ts";
import { askPayout } from "./money/payout-jobs.ts";
import {
  branchMoney,
  heldSale,
  heldSaleRows,
  isListed,
  payoutRows,
  payoutSummary,
  studioPayout,
  type PayoutRow,
  type PayoutState,
} from "./money/payout-reads.ts";
import { addPayoutStep, changePayout, lockPayouts } from "./money/payouts.ts";
import { us } from "./money/reads.ts";
import { branchOf } from "./reservations.ts";
import { send } from "./respond.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, later, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** How long a preview may be sent (the contract's StudioPayoutSendingPreview). */
const PREVIEW_MS = 10 * 60_000;

const record = (
  tx: Tx,
  request: FastifyRequest,
  operatorId: string,
  action: "payout.list" | "payout.read" | "payout.preview" | "payout.send" | "payout.check" | "held_sale.list",
  payoutId: string | null,
  reason: string | null,
  now: ServerNow,
) =>
  audit(tx, {
    actorId: operatorId,
    action,
    targetType: payoutId === null ? null : "payout",
    targetId: payoutId,
    reason,
    requestId: request.id,
    now,
  });

/** A row's place in a list: its instant and its id, so one that moves meanwhile makes no other be skipped. */
const CURSOR = /^(\d{1,17})\.([A-Za-z0-9_-]{1,64})$/u;
const placeOf = (cursor: string) => {
  const [, micros, id] = CURSOR.exec(cursor) ?? [];
  return micros === undefined || id === undefined ? undefined : { since: BigInt(micros), id };
};

/** S11's list (listStudioPayouts): the last prepared first. */
export async function listStudioPayouts(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { state?: PayoutState[]; branch_id?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const after = query.cursor === undefined ? undefined : placeOf(query.cursor);
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioPayouts", now);
    if ("refusal" in operator) return operator;
    if (query.cursor !== undefined && after === undefined) return { invalid: "cursor" };
    const rows = await payoutRows(
      tx,
      // An array: chosen first, then read by their ids.
      tx`p.id = ANY (ARRAY(
           SELECT p.id FROM app.payout p
           WHERE ${isListed(tx, query.state, now)}
             AND ${query.branch_id === undefined ? tx`true` : tx`p.branch_id = ${query.branch_id}`}
             AND ${
               after === undefined
                 ? tx`true`
                 : tx`(p.created_at < ${pgInstant(after.since)}
                       OR (p.created_at = ${pgInstant(after.since)} AND p.id COLLATE "C" > ${after.id}))`
             }
           ORDER BY p.created_at DESC, p.id COLLATE "C" LIMIT ${limit + 1}))
         ORDER BY p.created_at DESC, p.id COLLATE "C"`,
      now,
      false,
    );
    await record(tx, request, operator.userId, "payout.list", null, null, now);
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map(payoutSummary),
        ...(last === undefined ? {} : { next_cursor: `${last.prepared_us}.${last.id}` }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioPayoutPage", answer.page);
}

/**
 * One payout at one instant: its row stays still while what's about it is read, and the clock is read after (T1).
 * Nothing for one dropped, or with nothing left to pay.
 */
async function readOne(tx: Tx, deps: Pick<Deps, "clock">, payoutId: string) {
  await tx`SELECT 1 FROM app.payout WHERE id = ${payoutId} FOR SHARE`;
  const now = await deps.clock.sample(tx);
  return { value: await studioPayout(tx, payoutId, now), now };
}

/** One payout (getStudioPayout; S11). */
export async function getStudioPayout(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { payout_id: payoutId } = request.params as { payout_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const operator = studioActor(request, "getStudioPayout", await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const { value, now } = await readOne(tx, deps, payoutId);
    if (value === undefined) return { refusal: "NOT_FOUND" as const };
    await record(tx, request, operator.userId, "payout.read", payoutId, null, now);
    return { value };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioPayout", answer.value);
}

/** The sales whose money can't be paid out yet, and why (listStudioHeldSales; S11; T42): the oldest first. */
export async function listStudioHeldSales(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { state?: "waiting" | "held"; branch_id?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const { branch_id: branchId, state } = query;
  const after = query.cursor === undefined ? undefined : placeOf(query.cursor);
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioHeldSales", now);
    if ("refusal" in operator) return operator;
    if (query.cursor !== undefined && after === undefined) return { invalid: "cursor" };
    const rows = await heldSaleRows(tx, { branchId, state, after, limit: limit + 1 }, now);
    const [branch] =
      branchId === undefined ? [] : await tx<{ id: string }[]>`SELECT id FROM app.branch WHERE id = ${branchId}`;
    await record(tx, request, operator.userId, "held_sale.list", null, null, now);
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map(heldSale),
        ...(branch === undefined ? {} : { branch_money: await branchMoney(tx, branch.id, now) }),
        ...(last === undefined ? {} : { next_cursor: `${last.since_us}.${last.order_id}` }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioHeldSalePage", answer.page);
}

// ---- Sending (S11 / Approbation; FQ124).

/** What each payout would pay, on which account, sale by sale: the sending finds the very same, or sends nothing. */
const digestOf = (rows: readonly PayoutRow[]): Buffer =>
  createHash("sha256")
    .update(
      JSON.stringify(
        rows
          .map((row) => [row.id, row.account_id, row.lines.map((line) => [line.order_id, line.amount_xof])] as const)
          .sort(([a], [b]) => (a < b ? -1 : 1)),
      ),
    )
    .digest();
const totalOf = (rows: readonly PayoutRow[]): number => rows.reduce((sum, { amount_xof: xof }) => sum + xof, 0);
/** Those of `ids` that wait to be sent and have something to pay, whole. */
const leavingNow = (tx: Tx, ids: readonly string[], now: ServerNow) =>
  payoutRows(tx, tx`p.state = 'preparing' AND p.id = ANY (${[...ids]})`, now, true);

/**
 * What each shop would receive, every reason asked again (previewStudioPayouts; T42): the operator's own, for ten
 * minutes. It changes nothing.
 */
export async function previewStudioPayouts(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { payout_ids: asked } = request.body as { payout_ids: string[] };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "previewStudioPayouts", now);
    if ("refusal" in operator) return operator;
    const named = await tx<
      {
        id: string;
        reference: string;
        simulated: boolean;
        sent: boolean;
        branch_id: string;
        merchant_id: string;
        branch_name: string;
        zone_id: string;
        zone_name: string;
      }[]
    >`
      SELECT p.id, p.reference, p.simulated, p.approved_at IS NOT NULL AS sent, p.branch_id, p.merchant_id,
             b.name AS branch_name, z.id AS zone_id, z.name AS zone_name
      FROM app.payout p JOIN app.branch b ON b.id = p.branch_id JOIN app.zone z ON z.id = b.zone_id
      WHERE p.id = ANY (${asked})
    `;
    if (named.length < asked.length) return { refusal: "NOT_FOUND" as const };
    const place = ({ id }: { readonly id: string }) => asked.indexOf(id);
    const leaving = (await leavingNow(tx, asked, now)).sort((a, b) => place(a) - place(b));
    const leftOut = named.filter(({ id }) => !leaving.some((row) => row.id === id)).sort((a, b) => place(a) - place(b));
    const id = newId("psp");
    const expiresAt = later(now.epochMicroseconds, PREVIEW_MS);
    await tx`
      INSERT INTO app.payout_sending_preview ${tx({
        id,
        operator_id: operator.userId,
        payout_ids: leaving.map((row) => row.id),
        digest: digestOf(leaving),
        created_at: pgInstant(now.epochMicroseconds),
        expires_at: pgInstant(expiresAt),
      })}
    `;
    for (const payoutId of asked) await record(tx, request, operator.userId, "payout.preview", payoutId, null, now);
    return {
      value: {
        preview_id: id,
        simulated: named.some(({ simulated }) => simulated),
        currency: "XOF",
        payouts: leaving.map(payoutSummary),
        left_out: leftOut.map((row) => ({
          payout_id: row.id,
          reference: row.reference,
          branch: branchOf(row),
          why: row.sent ? "already_sent" : "nothing_left",
        })),
        total_xof: totalOf(leaving),
        expires_at: contractInstant(expiresAt),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer)
    return problem(reply, answer.refusal, answer.refusal === "NOT_FOUND" ? { param: "payout_ids" } : {});
  return send(reply, 200, "studio", "StudioPayoutSendingPreview", answer.value);
}

/** What the operator previewed; another's reads as none (T7). */
async function previewOf(tx: Tx, previewId: string, operatorId: string) {
  const [row] = await tx<{ payout_ids: string[]; digest: Buffer; expires_us: string }[]>`
    SELECT payout_ids, digest, ${us(tx, tx`expires_at`)} AS expires_us
    FROM app.payout_sending_preview WHERE id = ${previewId} AND operator_id = ${operatorId}
  `;
  return row;
}

/**
 * Locks what decides what these payouts pay (ADR-077): each shop's verification, the sales put aside, the shops'
 * accounts, then the payouts. Whatever would hold one of those sales waits for this sending, or was waited for (F14).
 */
async function lockToSend(tx: Tx, payoutIds: readonly string[]) {
  const ids = [...payoutIds];
  const shops = tx`ARRAY(SELECT p.merchant_id FROM app.payout p WHERE p.id = ANY (${ids}))`;
  await tx`SELECT 1 FROM app.verification WHERE merchant_id = ANY (${shops}) ORDER BY merchant_id COLLATE "C" FOR SHARE`;
  await tx`
    SELECT 1 FROM app.paid_order
    WHERE id = ANY (ARRAY(SELECT l.order_id FROM app.payout_line l WHERE l.payout_id = ANY (${ids})))
    ORDER BY id COLLATE "C" FOR UPDATE
  `;
  await tx`
    SELECT 1 FROM app.payout_account WHERE merchant_id = ANY (${shops}) AND replaced_at IS NULL
    ORDER BY id COLLATE "C" FOR SHARE
  `;
  return lockPayouts(tx, ids);
}

/**
 * Sends the payouts exactly as previewed, all of them or none (sendStudioPayouts; FQ124), in one transaction (T54): from
 * then on nothing holds their sales, and the worker gives the partner each instruction (T24). In turn: a preview that
 * isn't the operator's own, missing, naming it; one with nothing to send, STATE_CONFLICT; one past its time, or whose
 * payouts, sales, sums or accounts moved since, PREVIEW_STALE.
 */
export async function sendStudioPayouts(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { preview_id: previewId } = request.body as { preview_id: string };
  const operationId = "sendStudioPayouts";
  const refusal = async (tx: Tx): Promise<Refusing> => {
    const actor = studioActor(request, operationId, await deps.clock.sample(tx));
    return "refusal" in actor ? actor : undefined;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(refusal);
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt: Receipt = {
    callerId: actor?.kind === "studio" ? actor.userId : "",
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: refusal,
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const preview = await previewOf(tx, previewId, first.userId);
    if (preview === undefined) return { refusal: "NOT_FOUND", facts: { param: "preview_id" } };
    if (preview.payout_ids.length === 0) return { refusal: "STATE_CONFLICT" };
    const payouts = await lockToSend(tx, preview.payout_ids);
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    const leaving = await leavingNow(tx, preview.payout_ids, now);
    if (now.epochMicroseconds >= (fromMicros(preview.expires_us) ?? 0n) || !digestOf(leaving).equals(preview.digest))
      return { refusal: "PREVIEW_STALE" };

    for (const payout of payouts) {
      const row = leaving.find(({ id }) => id === payout.id);
      if (row === undefined) throw new Error("studio-payouts: a payout that leaves went missing");
      await changePayout(tx, payout, now, {
        state: "submitted",
        approved_by: operator.userId,
        approved_at: pgInstant(now.epochMicroseconds),
        account_id: row.account_id,
        amount_xof: row.amount_xof,
        to_send: true,
      });
      await tx`
        UPDATE app.payout_line l SET amount_xof = pays.amount
        FROM unnest(${row.lines.map((line) => line.order_id)}::text[], ${row.lines.map((line) => line.amount_xof)}::int8[])
             AS pays (order_id, amount)
        WHERE l.payout_id = ${payout.id} AND l.order_id = pays.order_id
      `;
      // A sale held since it was put aside joins the next preparation, if it can.
      await tx`DELETE FROM app.payout_line WHERE payout_id = ${payout.id} AND amount_xof IS NULL`;
      const step = { kind: "sent", byOperator: operator.userId, amountXof: row.amount_xof } as const;
      await addPayoutStep(tx, payout.id, step, now);
      await jobDue(tx, "payout.follow", payout.id, newId("job"), now);
      await record(tx, request, operator.userId, "payout.send", payout.id, null, now);
    }
    const sent = await payoutRows(tx, tx`p.id = ANY (${preview.payout_ids})`, now, false);
    const place = ({ id }: PayoutRow) => preview.payout_ids.indexOf(id);
    const value = {
      simulated: sent.some(({ simulated }) => simulated),
      currency: "XOF",
      payouts: sent.sort((a, b) => place(a) - place(b)).map(payoutSummary),
      total_xof: totalOf(sent),
      server_time: contractInstant(now.epochMicroseconds),
    };
    return { ok: { status: 201, audience: "studio", schema: "StudioPayoutSending", value, now } };
  });
}

/**
 * « Vérifier le statut » (reconcileStudioPayout; S11; F16): the partner is asked about this very payout, with the
 * reason, and no transaction open (T24). It never sends one (T41). A partner this server doesn't have gives no answer.
 */
export async function reconcileStudioPayout(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { payout_id: payoutId } = request.params as { payout_id: string };
  const { reason } = request.body as { reason: string };
  const may = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "reconcileStudioPayout", now);
    if ("refusal" in operator) return operator;
    const [its] = await tx<(Partner & { sent: boolean })[]>`
      SELECT provider, environment, simulated, approved_at IS NOT NULL AS sent FROM app.payout WHERE id = ${payoutId}
    `;
    if (its === undefined || (!its.sent && (await studioPayout(tx, payoutId, now)) === undefined))
      return { refusal: "NOT_FOUND" as const };
    await record(tx, request, operator.userId, "payout.check", payoutId, reason, now);
    return { operatorId: operator.userId, its };
  });
  if ("refusal" in may) return problem(reply, may.refusal);
  const { partner } = deps;
  const { operatorId, its } = may;
  const theirs = partner?.provider === its.provider && partner.environment === its.environment;
  const said: PartnerReply = !its.sent
    ? "nothing_to_ask"
    : theirs
      ? await askPayout(deps, partner, payoutId, { operatorId, reason })
      : "unreachable";
  const { value } = await deps.sql.begin((tx) => readOne(tx, deps, payoutId));
  // The last sale of one that isn't sent was held meanwhile.
  if (value === undefined) return problem(reply, "NOT_FOUND");
  return send(reply, 200, "studio", "StudioPayoutCheck", { reply: said, payout: value });
}
