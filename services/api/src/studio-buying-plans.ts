// Studio's Plans d'achat (the contract's listStudioBuyingPlans, listStudioBuyingPlanReports, getStudioBuyingPlan and
// decideStudioBuyingPlan; S05; spec §19; T1, T6, T7, T9, T12, T13, T24, T46, T54; FQ183, FQ186; docs/plans/stage-7-api.md
// sections 3 to 5 and 7). Support and administration read what anyone reads of a plan (./buying-plan-view.ts), who started
// it by their account reference alone, the offers that answer it, its reports and what was decided: nobody who joined it,
// nor where anyone can collect, nor who reported it. An administrator decides, and only about a plan somebody reported.
//
// A plan's version here is one more than its reports and its decisions, which are all kept (db/migrations/0124): it moves
// with one of them and with nothing else, so nobody decides about a plan without having read its last report.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { atOneTime } from "./authz/prices.ts";
import { lockBuyingPlan } from "./buying-plan-answers.ts";
import { after, cut, newest, placed, placeIn, plansAt, type At, type Place } from "./buying-plan-lists.ts";
import { buyingPlanLine, nameShown, planRows, planTitle, type PlanRow } from "./buying-plan-view.ts";
import { campaignRows } from "./campaign-view.ts";
import { imagesField } from "./catalog-entries.ts";
import {
  audit,
  idempotencyKey,
  ifMatch,
  outbox,
  requestHash,
  runCommand,
  type Outcome,
  type Receipt,
  type Refusing,
} from "./command.ts";
import { micros } from "./daily-prices.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { operatorOf } from "./operators.ts";
import { send } from "./respond.ts";
import { lineOf as offerLine } from "./studio-campaigns.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Verdict = "kept" | "removed";

/** The most offers a plan's page names, the last answered first (the contract's StudioBuyingPlan.offers). */
const OFFERS_SHOWN = 100;

const BAD_CURSOR = { refusal: "INVALID_REQUEST", facts: { param: "cursor" } } as const;
const instant = (us: string): string => contractInstant(BigInt(us));

// ---- A plan on its line.

/** What Studio alone reads of a plan: who started it, when, and all its zones, those that closed since too. */
interface Facts {
  readonly id: string;
  readonly creator: string;
  readonly started_us: string;
  readonly zones: readonly { readonly id: string; readonly name: string }[];
  readonly open_reports: number;
}

async function factsOf(tx: Tx, ids: readonly string[]): Promise<ReadonlyMap<string, Facts>> {
  const rows = await tx<Facts[]>`
    SELECT b.id, u.reference AS creator, ${micros(tx, tx`b.started_at`)} AS started_us,
           (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', z.id, 'name', z.name) ORDER BY pz.position)
            FROM app.buying_plan_zone pz JOIN app.zone z ON z.id = pz.zone_id WHERE pz.buying_plan_id = b.id) AS zones,
           (SELECT count(*)::int4 FROM app.buying_plan_report x
            WHERE x.buying_plan_id = b.id AND x.decision_id IS NULL) AS open_reports
    FROM app.buying_plan b JOIN app.app_user u ON u.id = b.creator_id
    WHERE b.id = ANY(${ids as string[]})`;
  return new Map(rows.map((row) => [row.id, row]));
}

const known = (facts: ReadonlyMap<string, Facts>, id: string): Facts => {
  const found = facts.get(id);
  if (found === undefined) throw new Error("studio-buying-plans: a plan went missing in its own transaction");
  return found;
};

/** The contract's StudioBuyingPlanSummary, but for how many of its reports wait. */
const lineOf = (row: PlanRow, facts: Facts, deps: Pick<Deps, "storage">, now: ServerNow) => ({
  ...buyingPlanLine(row, deps, now),
  zones: facts.zones,
  started_at: instant(facts.started_us),
});

/**
 * S05's plans (listStudioBuyingPlans): those that are open, the newest first, or those that ended, the last to end first;
 * then by id. A cursor is a place in that order, as in « Bons plans » (./buying-plan-lists.ts).
 */
export async function listStudioBuyingPlans(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const {
    view = "open",
    cursor,
    limit = 20,
  } = request.query as {
    view?: "open" | "ended";
    cursor?: string;
    limit?: number;
  };
  const answer = await deps.sql.begin(async (tx) => {
    const first = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioBuyingPlans", first);
    if ("refusal" in operator) return operator;
    const from = cursor === undefined ? undefined : placeIn(cursor);
    if (cursor !== undefined && from === undefined) return BAD_CURSOR;
    // Every plan lasts thirty days, so the newest ends last (0121); each that ended did when it's written, or then (0124).
    const ended = view === "ended";
    const line = (plan: "p" | "b"): At => ({
      at: ended ? tx`COALESCE(${tx(plan)}.ended_at, ${tx(plan)}.ends_at)` : tx`${tx(plan)}.ends_at`,
      id: tx`${tx(plan)}.id`,
    });
    const { rows, now } = await plansAt(
      deps,
      tx,
      (at) => {
        const time = pgInstant(at.epochMicroseconds);
        const those = ended
          ? tx`COALESCE(p.ended_at, p.ends_at) <= ${time}`
          : tx`p.state = 'open' AND p.ends_at > ${time}`;
        return tx`b.id = ANY(ARRAY(
            SELECT p.id::text FROM app.buying_plan p
            WHERE ${those} AND ${from === undefined ? tx`true` : after(tx, line("p"), from)}
            ORDER BY ${newest(tx, line("p"))} LIMIT ${limit + 1}))
          ORDER BY ${newest(tx, line("b"))}`;
      },
      first,
    );
    const { shown, last } = cut(rows, limit);
    const facts = await factsOf(tx, ids(shown));
    const next = last && placed({ us: BigInt((ended ? last.ended_us : last.ends_us) ?? 0), id: last.id });
    return {
      page: {
        items: shown.map((row) => {
          const its = known(facts, row.id);
          return { ...lineOf(row, its, deps, now), open_reports: its.open_reports };
        }),
        ...(next === undefined ? {} : { next_cursor: next }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, "facts" in answer ? answer.facts : undefined);
  return send(reply, 200, "studio", "StudioBuyingPlanPage", answer.page);
}

const ids = (rows: readonly { readonly id: string }[]): string[] => rows.map((row) => row.id);

// ---- Those somebody reported.

interface Reported {
  readonly id: string;
  /** Whether one of its reports waits. */
  readonly open: boolean;
  readonly reports: number;
  readonly reasons: string[];
  /** When the first of those that wait came; once none does, the first of all. */
  readonly first_us: string;
  readonly outcome: Verdict | null;
}

/** A place in the queue: in its first half, where a report waits, or its second; then as in any list. */
const HALVES = ["open", "decided"] as const;
function queuePlace(cursor: string): (Place & { readonly open: boolean }) | undefined {
  const [half = "", ...rest] = cursor.split(".");
  const place = placeIn(rest.join("."));
  return place === undefined || !HALVES.some((one) => one === half) ? undefined : { ...place, open: half === "open" };
}

/** The reported plans that `state` asks for, after `from`: one line for a plan, those that wait first, the oldest first. */
const queue = (tx: Tx, state: "open" | "decided" | undefined, from: ReturnType<typeof queuePlace>, limit: number) => {
  const later = from && tx`(q.first_at, q.id) > (${pgInstant(from.us)}::timestamptz, ${from.id}::text COLLATE "C")`;
  return tx<Reported[]>`
    SELECT q.id, q.open, q.reports, q.reasons::text[] AS reasons, ${micros(tx, tx`q.first_at`)} AS first_us,
           (SELECT d.outcome FROM app.buying_plan_decision d WHERE d.buying_plan_id = q.id
            ORDER BY d.decided_at DESC, d.id COLLATE "C" DESC LIMIT 1) AS outcome
    FROM (SELECT x.buying_plan_id::text COLLATE "C" AS id, bool_or(x.decision_id IS NULL) AS open, count(*)::int4 AS reports,
                 array_agg(DISTINCT x.reason COLLATE "C" ORDER BY x.reason COLLATE "C") AS reasons,
                 COALESCE(min(x.created_at) FILTER (WHERE x.decision_id IS NULL), min(x.created_at)) AS first_at
          FROM app.buying_plan_report x
          -- Those that wait are few, and have an index; every report is kept.
          WHERE ${
            state === "open"
              ? tx`x.buying_plan_id IN (SELECT w.buying_plan_id FROM app.buying_plan_report w WHERE w.decision_id IS NULL)`
              : tx`true`
          }
          GROUP BY x.buying_plan_id) q
    WHERE ${state === undefined ? tx`true` : tx`q.open = ${state === "open"}`}
      AND ${later === undefined ? tx`true` : from?.open === true ? tx`(NOT q.open OR ${later})` : tx`(NOT q.open AND ${later})`}
    ORDER BY q.open DESC, q.first_at, q.id LIMIT ${limit + 1}`;
};

/**
 * S05's reported Plans d'achat (listStudioBuyingPlanReports): one line for a plan, what it asks for, who started it by
 * their reference, why it was reported and since when, and once nothing waits, what was last decided. Never who reported
 * it. Read whole, or those that wait alone, none that waits all along is missed; one decided between two pages may be there
 * twice, and one reported again meanwhile is back in the first half.
 */
export async function listStudioBuyingPlanReports(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const {
    state,
    cursor,
    limit = 20,
  } = request.query as {
    state?: "open" | "decided";
    cursor?: string;
    limit?: number;
  };
  const answer = await deps.sql.begin(async (tx) => {
    const first = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioBuyingPlanReports", first);
    if ("refusal" in operator) return operator;
    const from = cursor === undefined ? undefined : queuePlace(cursor);
    if (cursor !== undefined && from === undefined) return BAD_CURSOR;
    const { shown, last } = cut(await queue(tx, state, from, limit), limit);
    const { rows, now } = await plansAt(deps, tx, () => tx`b.id = ANY(${ids(shown)})`, first);
    const plans = new Map(rows.map((row) => [row.id, row]));
    const facts = await factsOf(tx, ids(shown));
    return {
      page: {
        items: shown.map((one) => {
          const plan = plans.get(one.id);
          if (plan === undefined) throw new Error("studio-buying-plans: a reported plan went missing");
          return {
            buying_plan_id: one.id,
            title: planTitle(plan),
            condition: plan.condition,
            ...nameShown(plan, now),
            creator: known(facts, one.id).creator,
            plan_state: plan.state,
            reasons: one.reasons,
            reports: one.reports,
            state: one.open ? "open" : "decided",
            ...(one.open || one.outcome === null ? {} : { outcome: one.outcome }),
            first_reported_at: instant(one.first_us),
          };
        }),
        ...(last === undefined
          ? {}
          : { next_cursor: `${last.open ? "open" : "decided"}.${placed({ us: BigInt(last.first_us), id: last.id })}` }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, "facts" in answer ? answer.facts : undefined);
  return send(reply, 200, "studio", "StudioBuyingPlanReportPage", answer.page);
}

// ---- One plan.

interface Report {
  readonly id: string;
  readonly open: boolean;
  readonly reason: string;
  readonly note: string | null;
  readonly received_us: string;
}

/** Its reports, those that wait first, the oldest first; then those decided, the newest first. Never who sent one. */
const reportsOf = (tx: Tx, id: string) => tx<Report[]>`
  SELECT x.id, x.decision_id IS NULL AS open, x.reason, x.note, ${micros(tx, tx`x.created_at`)} AS received_us
  FROM app.buying_plan_report x WHERE x.buying_plan_id = ${id}
  ORDER BY x.decision_id IS NULL DESC, CASE WHEN x.decision_id IS NULL THEN x.created_at END, x.created_at DESC,
           x.id COLLATE "C"`;

interface Decision {
  readonly id: string;
  readonly outcome: Verdict;
  readonly reason: string;
  readonly decided_by: string;
  readonly name: string | null;
  readonly decided_us: string;
  readonly reports_decided: number;
}

const decisionsOf = (tx: Tx, id: string) => tx<Decision[]>`
  SELECT d.id, d.outcome, d.reason, d.decided_by, u.display_name AS name, ${micros(tx, tx`d.decided_at`)} AS decided_us,
         d.reports_decided
  FROM app.buying_plan_decision d JOIN app.app_user u ON u.id = d.decided_by
  WHERE d.buying_plan_id = ${id} ORDER BY d.decided_at DESC, d.id COLLATE "C" DESC`;

/** Its version in Studio (the contract's StudioBuyingPlan.version). */
const versionOf = (reports: readonly Report[], decisions: readonly Decision[]): number =>
  1 + reports.length + decisions.length;

/**
 * A plan's page (the contract's StudioBuyingPlan). The caller holds the plan, at least shared, and read `first` after it:
 * nothing is decided, and it doesn't end, while its parts are read one after the other. A report may still come: the
 * version says which ones are on the page.
 */
async function pageOf(deps: Deps, tx: Tx, id: string, first: ServerNow) {
  const given = await tx<{ id: string }[]>`
    SELECT q.campaign_id AS id FROM app.buying_plan_proposal q WHERE q.buying_plan_id = ${id}
    ORDER BY q.answered_at DESC, q.campaign_id COLLATE "C" LIMIT ${OFFERS_SHOWN}`;
  const { answer, now } = await atOneTime(deps.clock, tx, first, async (at) => {
    const [plan] = await planRows(tx, tx`b.id = ${id}`, at);
    if (plan === undefined) throw new Error("studio-buying-plans: a plan went missing under its own lock");
    const offers = await campaignRows(tx, tx`c.id = ANY(${ids(given)})`, at);
    return { plan, offers, ahead: plan.ahead || offers.some((row) => row.ahead) };
  });
  const { plan, offers } = answer;
  const facts = known(await factsOf(tx, [id]), id);
  const byId = new Map(offers.map((row) => [row.id, row]));
  const lines = [];
  for (const row of given.flatMap((one) => byId.get(one.id) ?? [])) lines.push(await offerLine(tx, deps, row, now));
  const reports = await reportsOf(tx, id);
  const decisions = await decisionsOf(tx, id);
  const value = {
    ...lineOf(plan, facts, deps, now),
    ...imagesField(plan.product, deps.storage),
    open_reports: reports.filter((report) => report.open).length,
    creator: facts.creator,
    offers: lines,
    reports: reports.map((report) => ({
      id: report.id,
      state: report.open ? "open" : "decided",
      reason: report.reason,
      ...(report.note === null ? {} : { note: report.note }),
      received_at: instant(report.received_us),
    })),
    decisions: decisions.map((decision) => ({
      id: decision.id,
      outcome: decision.outcome,
      reason: decision.reason,
      by: operatorOf(decision.decided_by, decision.name),
      decided_at: instant(decision.decided_us),
      reports_decided: decision.reports_decided,
    })),
    version: versionOf(reports, decisions),
    server_time: contractInstant(now.epochMicroseconds),
  };
  return { value, now };
}

/** One plan (getStudioBuyingPlan; S05), reported or not, open, ended or removed; a guessed one NOT_FOUND (T7). */
export async function getStudioBuyingPlan(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { buying_plan_id: id } = request.params as { buying_plan_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const operator = studioActor(request, "getStudioBuyingPlan", await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const [plan] = await tx`SELECT 1 FROM app.buying_plan WHERE id = ${id} FOR SHARE`;
    if (plan === undefined) return { refusal: "NOT_FOUND" as const };
    return pageOf(deps, tx, id, await deps.clock.sample(tx));
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioBuyingPlan", answer.value);
}

// ---- What an administrator decides.

interface Deciding {
  readonly id: string;
  readonly outcome: Verdict;
  readonly reason: string;
  /** The reports it settles. */
  readonly settles: readonly string[];
  readonly operatorId: string;
  readonly requestId: string;
}

/**
 * Writes the decision. A plan removed stays where it ended, or ends now: nobody finds it any more but those who are in it
 * (./authz/buying-plans.ts), and nothing else of it changes, so its shops' offers go on (T72). Everyone else is told
 * nothing but that, and not why (FQ186).
 */
async function decided(tx: Tx, its: Deciding, now: ServerNow): Promise<void> {
  const { id, outcome, reason, settles, operatorId, requestId } = its;
  const at = pgInstant(now.epochMicroseconds);
  if (outcome === "removed") {
    await tx`
      UPDATE app.buying_plan SET state = 'removed', ended_at = COALESCE(ended_at, LEAST(${at}::timestamptz, ends_at))
      WHERE id = ${id}`;
    await outbox(tx, {
      type: "buying_plan.removed",
      aggregateType: "buying_plan",
      aggregateId: id,
      // Its publication is the first, its creator's closure the second (./buying-plans.ts).
      aggregateVersion: 3,
      requestId,
      now,
      payload: { buying_plan_id: id },
    });
  }
  const decisionId = newId("pad");
  await tx`
    INSERT INTO app.buying_plan_decision ${tx({
      id: decisionId,
      buying_plan_id: id,
      outcome,
      reason,
      decided_by: operatorId,
      decided_at: at,
      reports_decided: settles.length,
    })}`;
  await tx`UPDATE app.buying_plan_report SET decision_id = ${decisionId} WHERE id = ANY(${settles as string[]})`;
  await audit(tx, {
    actorId: operatorId,
    action: outcome === "removed" ? "buying_plan.remove" : "buying_plan_reports.keep",
    targetType: "buying_plan",
    targetId: id,
    reason,
    requestId,
    now,
  });
}

/**
 * Keeps a reported plan, or removes it for good (decideStudioBuyingPlan; S05; FQ186), an administrator's, under its key
 * and the version read (T54): the policy; the plan's lock, which a report, a join, an answer and its closure wait for; then
 * the clock and the policy again (T1). In this order: a report or a decision since, VERSION_CONFLICT; one removed already,
 * and one of the reports named that doesn't wait, or isn't this plan's, STATE_CONFLICT. Keeping settles the reports named,
 * removing every one. The answer is the plan as it leaves it.
 */
export async function decideStudioBuyingPlan(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { buying_plan_id: id } = request.params as { buying_plan_id: string };
  const {
    outcome,
    report_ids: named,
    reason,
  } = request.body as { outcome: Verdict; report_ids: string[]; reason: string };
  const operationId = "decideStudioBuyingPlan";
  const refusal = async (tx: Tx): Promise<Refusing> => {
    const operator = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const [plan] = await tx`SELECT 1 FROM app.buying_plan WHERE id = ${id}`;
    return plan === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
  const expected = ifMatch(request.headers["if-match"]);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined || expected === undefined) {
    const refused = await deps.sql.begin(refusal);
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: key === undefined ? "Idempotency-Key" : "If-Match" });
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
    await lockBuyingPlan(tx, id);
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    const [gone] = await tx`SELECT 1 FROM app.buying_plan WHERE id = ${id} AND state = 'removed'`;
    const reports = await reportsOf(tx, id);
    const decisions = await decisionsOf(tx, id);
    const version = versionOf(reports, decisions);
    if (expected !== version) return { refusal: "VERSION_CONFLICT", facts: { current_version: version } };
    const waiting = ids(reports.filter((report) => report.open));
    if (gone !== undefined || !named.every((one) => waiting.includes(one))) return { refusal: "STATE_CONFLICT" };
    const settles = outcome === "removed" ? waiting : named;
    await decided(tx, { id, outcome, reason, settles, operatorId: operator.userId, requestId: request.id }, now);
    const { value } = await pageOf(deps, tx, id, now);
    return { ok: { status: 201, audience: "studio", schema: "StudioBuyingPlan", value, now } };
  });
}
