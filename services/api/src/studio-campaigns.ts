// Studio's Plans d'offre (the contract's listStudioCampaigns, getStudioCampaign and decideStudioCampaign; S06; spec §12,
// §19, §30, §33; T1, T3, T6, T7, T9, T13, T22, T23, T36, T37, T54, T55, T72; FQ135, FQ140, FQ142, FQ143;
// docs/plans/stage-6-studio.md). Administration, support and finance read them: their terms, their three numbers, where
// their pieces are, what became of each place at the close and of each purchase after it, and what Mon Bro decided there.
// Counts alone: nobody who takes part is named, nor any payment. An administrator stops a plan's new places, lets them
// start again, or cancels it, with a reason; never a price, a date or a place (T36). Every read and every decision is in
// the audit trail.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Actor } from "./authz/actor.ts";
import { planTitles } from "./buying-plan-view.ts";
import { cancellationIn, decisionsOf, stopIn, type Act } from "./campaign-decisions.ts";
import { endCampaign, lockCampaign, type LockedCampaign } from "./campaign-end.ts";
import { campaignPage } from "./campaign-list.ts";
import { purchasesOf, type Pickups } from "./campaign-result.ts";
import { VERIFICATION_US } from "./campaign-terms.ts";
import {
  backOf,
  branchCardOf,
  campaignRows,
  givenBackOf,
  termsOf,
  type CampaignRow,
  type GivenBack,
} from "./campaign-view.ts";
import {
  audit,
  idempotencyKey,
  outbox,
  requestHash,
  runCommand,
  type Outcome,
  type Receipt,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { moneyOfPlan, ownMoney, partOf, yourPart } from "./money/whose.ts";
import { operatorOf } from "./operators.ts";
import { lapsedUnits } from "./reservation-holds.ts";
import { readBranchRef } from "./reservations.ts";
import { send } from "./respond.ts";
import { viewerOf } from "./studio-support.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** How long past its price's hour a plan still being checked reads as late (spec §33: its check ends within a minute of it). */
const LATE_AFTER_US = VERIFICATION_US + 60_000_000n;

/** Whoever reads a plan's page: what they are to its money is said to them alone (FQ150). */
interface Reader {
  readonly actor: Actor;
  readonly userId: string;
}

const instant = (us: string): string => contractInstant(BigInt(us));

const record = (
  tx: Tx,
  request: FastifyRequest,
  operatorId: string,
  { act, campaignId, reason }: { act: "list" | "read" | Act; campaignId: string | null; reason: string | null },
  now: ServerNow,
) =>
  audit(tx, {
    actorId: operatorId,
    action: `campaign.${act}`,
    targetType: campaignId === null ? null : "campaign",
    targetId: campaignId,
    reason,
    requestId: request.id,
    now,
  });

/** A plan on its line in Studio (the contract's StudioCampaignSummary): its shop's own line, and its branch. */
export const lineOf = async (tx: Tx, deps: Pick<Deps, "storage">, row: CampaignRow, now: ServerNow) => ({
  ...branchCardOf(row, deps),
  branch: await readBranchRef(tx, row.branch_id),
  late: row.state === "verifying" && now.epochMicroseconds > BigInt(row.closes_us) + LATE_AFTER_US,
  ...(row.state === "cancelled" && row.ended_us !== null ? { cancelled_at: instant(row.ended_us) } : {}),
});

/** S06's list (listStudioCampaigns): the plans that run, or with `view=ended` those that ended (./campaign-list.ts). */
export async function listStudioCampaigns(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const {
    view = "running",
    merchant_id: merchantId,
    cursor,
    limit = 20,
  } = request.query as { view?: "running" | "ended"; merchant_id?: string; cursor?: string; limit?: number };
  const answer = await deps.sql.begin(async (tx) => {
    const first = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioCampaigns", first);
    if ("refusal" in operator) return operator;
    const of = merchantId === undefined ? tx`true` : tx`c.merchant_id = ${merchantId}`;
    const page = await campaignPage(deps.clock, tx, first, { of, view, cursor, limit });
    if (page === null) return { refusal: "INVALID_REQUEST", facts: { param: "cursor" } } as const;
    const { rows, next, now } = page;
    await record(tx, request, operator.userId, { act: "list", campaignId: null, reason: null }, now);
    const items = [];
    for (const row of rows) items.push(await lineOf(tx, deps, row, now));
    return {
      page: {
        items,
        ...(next === undefined ? {} : { next_cursor: next }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, "facts" in answer ? answer.facts : undefined);
  return send(reply, 200, "studio", "StudioCampaignPage", answer.page);
}

// ---- One plan.

/** Where its pieces are (the contract's StudioCampaignStock; T22, T23): `lacks` when it still has some to hand over. */
async function stockOf(tx: Tx, row: CampaignRow, lacks: boolean, now: ServerNow): Promise<Record<string, unknown>> {
  const line = { branch: tx`${row.branch_id}`, variant: tx`${row.variant_id}`, condition: tx`${row.condition}` };
  const [its] = await tx<{ kept: number; sold: number; given_back: number; short: number }[]>`
    SELECT COALESCE(sum(m.pooled_delta), 0)::int4 AS kept,
           COALESCE(-sum(m.pooled_delta) FILTER (WHERE m.reason = 'allot'), 0)::int4 AS sold,
           COALESCE(-sum(m.pooled_delta) FILTER (WHERE m.reason = 'unpool'), 0)::int4 AS given_back,
           (SELECT GREATEST(s.uncovered - ${lapsedUnits(tx, line, pgInstant(now.epochMicroseconds))}, 0)::int4
            FROM app.branch_stock s
            WHERE s.branch_id = ${row.branch_id} AND s.variant_id = ${row.variant_id}
              AND s.condition = ${row.condition}) AS short
    FROM app.stock_move m WHERE m.campaign_id = ${row.id}`;
  if (its === undefined) throw new Error("studio-campaigns: a sum with no row");
  const { short, ...pieces } = its;
  return { ...pieces, ...(lacks ? { short } : {}) };
}

/** Why a place of the list doesn't count, in the contract's order. */
const REASONS = [
  "payment_failed",
  "no_place",
  "amount_mismatch",
  "payment_taken_back",
  "dispute",
  "not_confirmed",
  "plan_cancelled",
];

/**
 * What became of the pieces of its list (the contract's StudioCampaignClose; spec §12; T36; ADR-095), from its close on: what the
 * list says until it's decided, then what the decision said for good. A plan cancelled after its close counted those it
 * gave their money back; any other place ended before it, or had no answer yet. None for one cancelled before its close.
 */
async function closeOf(tx: Tx, row: CampaignRow, now: ServerNow): Promise<Record<string, unknown> | undefined> {
  const until = row.state === "cancelled" ? BigInt(row.ended_us ?? 0) : now.epochMicroseconds;
  if (until < BigInt(row.closes_us)) return undefined;
  const decided = row.state === "successful" || row.state === "unsuccessful";
  const listed = decided
    ? tx`SELECT CASE WHEN w.counted THEN 'counted' ELSE w.because END AS became, r.quantity
         FROM app.campaign_roll w JOIN app.participation r ON r.id = w.participation_id WHERE w.campaign_id = ${row.id} AND w.listed`
    : row.state === "cancelled"
      ? tx`SELECT CASE WHEN r.confirmed_at IS NOT NULL AND COALESCE(r.ended_because, 'plan_cancelled') = 'plan_cancelled'
                       THEN 'counted' ELSE COALESCE(r.ended_because, 'plan_cancelled') END AS became, r.quantity
           FROM app.places_at_close(${row.id}) l JOIN app.participation r ON r.id = l.participation_id WHERE l.listed`
      : tx`SELECT CASE WHEN l.counted THEN 'counted' WHEN l.still_open THEN 'to_check' ELSE l.because END AS became, r.quantity
           FROM app.places_at_close(${row.id}) l JOIN app.participation r ON r.id = l.participation_id WHERE l.listed`;
  const counts = await tx<{ became: string; places: number }[]>`
    SELECT its.became, sum(its.quantity)::int4 AS places FROM (${listed}) its GROUP BY its.became`;
  const places = new Map(counts.map(({ became, places: many }) => [became, many]));
  return {
    listed: counts.reduce((all, { places: many }) => all + many, 0),
    to_check: places.get("to_check") ?? 0,
    ...(decided && row.ended_us !== null ? { decided_at: instant(row.ended_us) } : {}),
    not_counted: REASONS.flatMap((reason) => {
      const many = places.get(reason);
      return many === undefined ? [] : [{ reason, places: many }];
    }),
  };
}

/**
 * How many of its buyers its end hasn't reached yet: their order is still open, so nothing is owed back, or their purchase
 * isn't made (./campaign-end.ts `finishPlace`, which never gives up). Its buyers read its end from the first instant.
 */
async function unsettledOf(tx: Tx, { id }: CampaignRow): Promise<number> {
  const [row] = await tx<{ places: number }[]>`
    SELECT count(*)::int4 AS places FROM app.participation r
    WHERE r.campaign_id = ${id} AND r.ended_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM app.reservation made WHERE made.participation_id = r.id)`;
  return row?.places ?? 0;
}

/** The last hour buyers may leave in, in microseconds. */
const LAST_HOUR = 3_600_000_000n;

/**
 * How many pieces buyers who had paid gave up in the last hour they could: while they were there the price everyone read was
 * lower (T28, T37). Places held and never paid lowered nothing.
 */
async function leftLateOf(tx: Tx, { id, cancel_before_us: until }: CampaignRow): Promise<number> {
  const [row] = await tx<{ pieces: number }[]>`
    SELECT COALESCE(sum(quantity), 0)::int4 AS pieces FROM app.participation
    WHERE campaign_id = ${id} AND ended_because = 'buyer_cancelled' AND confirmed_at IS NOT NULL
      AND ended_at >= ${pgInstant(BigInt(until) - LAST_HOUR)}`;
  return row?.pieces ?? 0;
}

/**
 * The Plans d'achat it answers (ADR-111), ended and removed ones too, the last answered first: each by its id and its
 * product's title, as its own page in Studio says it (./studio-buying-plans.ts).
 */
async function answersOf(tx: Tx, { id }: CampaignRow): Promise<Record<string, unknown>[]> {
  const given = await tx<{ id: string }[]>`
    SELECT q.buying_plan_id AS id FROM app.buying_plan_proposal q WHERE q.campaign_id = ${id}
    ORDER BY q.answered_at DESC, q.buying_plan_id COLLATE "C"`;
  if (given.length === 0) return [];
  const titles = await planTitles(
    tx,
    given.map((one) => one.id),
  );
  return given.map((one) => ({ buying_plan_id: one.id, title: titles.get(one.id) }));
}

/**
 * A plan's page (the contract's StudioCampaign). The caller holds the plan, at least shared, and read `now` after it. So no
 * place is taken, paid or given back, and nothing ends, while its parts are read one after the other: they add up. What
 * only shares that lock, the jobs that carry an end out and the purchases after it (ADR-079), changes no two of them.
 */
async function pageOf(tx: Tx, deps: Pick<Deps, "storage">, id: string, viewer: Reader, now: ServerNow) {
  const [row] = await campaignRows(tx, tx`c.id = ${id}`, now);
  if (row === undefined) throw new Error("studio-campaigns: a plan went missing under its own lock");
  const ended = row.ended_us !== null;
  const pickups: Pickups | undefined =
    row.state === "successful" ? (await purchasesOf(tx, row, now)).pickups : undefined;
  const close = await closeOf(tx, row, now);
  const decisions = await decisionsOf(tx, id);
  return {
    ...(await lineOf(tx, deps, row, now)),
    published_at: instant(row.published_us),
    ...termsOf(row, now),
    stock: await stockOf(tx, row, !ended || (pickups?.to_hand_over ?? 0) > 0, now),
    ...(close === undefined ? {} : { close }),
    ...(pickups === undefined ? {} : { pickups }),
    ...backOf(row),
    ...(ended ? { unsettled: await unsettledOf(tx, row) } : {}),
    left_late: await leftLateOf(tx, row),
    ...(row.state === "cancelled" && row.ended_us !== null
      ? {
          cancelled: {
            at: instant(row.ended_us),
            by: cancellationIn(decisions) === undefined ? "shop" : "mon_bro",
          },
        }
      : {}),
    answers: await answersOf(tx, row),
    decisions: decisions.map(({ act, reason, decided_by: by, name, decided_us: at }) => ({
      act,
      reason,
      by: operatorOf(by, name),
      at: instant(at),
    })),
    ...yourPart(await partOf(tx, viewer.actor, await moneyOfPlan(tx, id, viewer.userId), now)),
  };
}

/** One plan (getStudioCampaign; S06). Whoever joins it, or its end, waits for the moment this takes. */
export async function getStudioCampaign(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { campaign_id: id } = request.params as { campaign_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const operator = studioActor(request, "getStudioCampaign", await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const [plan] = await tx`SELECT 1 FROM app.campaign WHERE id = ${id} FOR SHARE`;
    if (plan === undefined) return { refusal: "NOT_FOUND" as const };
    const now = await deps.clock.sample(tx);
    await record(tx, request, operator.userId, { act: "read", campaignId: id, reason: null }, now);
    return { value: await pageOf(tx, deps, id, { actor: viewerOf(request), ...operator }, now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioCampaign", answer.value);
}

// ---- What an administrator decides.

interface Deciding {
  readonly campaignId: string;
  readonly act: Act;
  readonly reason: string;
  readonly operatorId: string;
  readonly requestId: string;
}

/**
 * Writes the decision at `now`, or says it can't be made: a plan is cancelled until it's decided, and stopped and resumed
 * in turn until its close (T3). The caller holds the lock of a plan that hasn't ended, and read `now` after it (T1).
 */
async function decided(tx: Tx, plan: LockedCampaign, its: Deciding, now: ServerNow): Promise<boolean> {
  const { campaignId, act, operatorId, requestId } = its;
  const before = await decisionsOf(tx, campaignId);
  const stopped = stopIn(before) !== undefined;
  if (act !== "cancel" && (now.epochMicroseconds >= plan.closes || (act === "stop") === stopped)) return false;
  const decisionId = newId("cdn");
  const number = (before[0]?.number ?? 0) + 1;
  await tx`
    INSERT INTO app.campaign_decision ${tx({
      id: decisionId,
      campaign_id: campaignId,
      number,
      act,
      reason: its.reason,
      decided_by: operatorId,
      decided_at: pgInstant(now.epochMicroseconds),
    })}`;
  if (act === "cancel") {
    const end = { outcome: "cancelled", cancelledBy: operatorId, decisionId } as const;
    await endCampaign(tx, { id: campaignId, branchId: plan.branchId }, end, requestId, now);
    return true;
  }
  await outbox(tx, {
    type: act === "stop" ? "campaign.stopped" : "campaign.resumed",
    aggregateType: "campaign",
    aggregateId: campaignId,
    // Its publication is the first, its end the last (./campaign-end.ts `endCampaign`).
    aggregateVersion: number + 1,
    requestId,
    now,
    payload: { branch_id: plan.branchId },
  });
  return true;
}

/**
 * Whether cancelling the plan would give back more at `now` than `seen`, what the administrator read before deciding: more
 * buyers, more pieces or more money (T54). The caller holds the plan's lock, so nobody joins or pays meanwhile.
 */
async function moreThanSeen(tx: Tx, campaignId: string, seen: GivenBack, now: ServerNow): Promise<boolean> {
  const [row] = await campaignRows(tx, tx`c.id = ${campaignId}`, now);
  if (row === undefined) throw new Error("studio-campaigns: a plan went missing under its own lock");
  const { buyers, pieces, back_xof } = givenBackOf(row);
  return buyers > seen.buyers || pieces > seen.pieces || back_xof > seen.back_xof;
}

/**
 * « Arrêter les nouvelles participations », « Reprendre les participations » and « Annuler le plan »
 * (decideStudioCampaign; S06; FQ143), under its key (T54): the policy, the plan's lock, the policy again at the clock
 * after it (T1). Another person's step than whoever works at its shop or has a place there (FQ150). One that can't be
 * decided so any more, or is already, STATE_CONFLICT; a cancellation that would give back more than what was read before
 * it, PREVIEW_STALE. The answer is the plan as it leaves it.
 */
export async function decideStudioCampaign(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { campaign_id: campaignId } = request.params as { campaign_id: string };
  const { decision: act, reason, seen } = request.body as { decision: Act; reason: string; seen?: GivenBack };
  const operationId = "decideStudioCampaign";
  const refusal = async (tx: Tx): Promise<Refusing> => {
    const actor = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in actor) return actor;
    const [plan] = await tx`SELECT 1 FROM app.campaign WHERE id = ${campaignId}`;
    return plan === undefined ? { refusal: "NOT_FOUND" } : undefined;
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
    const refused = await refusal(tx);
    if (refused) return refused;
    const plan = await lockCampaign(tx, campaignId);
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    const viewer = { actor: viewerOf(request), userId: operator.userId };
    const own = await ownMoney(tx, viewer.actor, await moneyOfPlan(tx, campaignId, viewer.userId), "campaign_id", now);
    if (own !== undefined) return own;
    const its = { campaignId, act, reason, operatorId: operator.userId, requestId: request.id };
    if (plan === undefined || plan.ended) return { refusal: "STATE_CONFLICT" };
    if (seen !== undefined && (await moreThanSeen(tx, campaignId, seen, now))) return { refusal: "PREVIEW_STALE" };
    if (!(await decided(tx, plan, its, now))) return { refusal: "STATE_CONFLICT" };
    await record(tx, request, operator.userId, { act, campaignId, reason }, now);
    const value = await pageOf(tx, deps, campaignId, viewer, now);
    return { ok: { status: 201, audience: "studio", schema: "StudioCampaign", value, now } };
  });
}
