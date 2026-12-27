// Studio's reported requests, slice 8's part 4 (the contract's listStudioIntentReports, getStudioIntent,
// previewStudioIntentRemoval, dismissStudioIntentReports and removeStudioIntent; S05; spec §19; ux §19;
// FQ69, FQ71, FQ74; T1, T6, T7, T8, T13, T14, T46, T54; docs/plans/stage-2-support.md section 5).
//
// Studio reads a request only through its reports: one no branch reported answers NOT_FOUND. Support and admin
// read the queue, a reported request (its terms and photos, its buyer by their account reference alone, its
// reports, its offers by branch with their totals, its threads and reservations counted, its decisions) and
// preview a removal; never its budget (T8), a name or a number (T13). Only an admin decides (FQ71): dismiss
// the request's open reports, naming each as read, or remove the request as previewed. A removal writes the
// request `removed` and nothing else of it: every branch's lead, offer state and thread read that state
// (./leads.ts, ./offer-states.ts, ./threads.ts; FQ69), its buyer reads it removed, never the reason or who
// reported it (FQ74), and its reservations stay as they are (spec §19: the handover and the cancellations
// keep it removed, ./purchases.ts, ./reservations.ts, ./studio-support.ts). Finance has nothing here (spec
// §32's least privilege): `decide`'s `studio.call` refuses it before anything is looked up.
//
// Locks (T24; no new object in its order): a decision takes the request `FOR NO KEY UPDATE` (ADR-042's
// request), then its open reports, rows of the request; a report takes the request `FOR SHARE` after its
// grants (./leads.ts `reportIntent`), so the two wait on each other. A preview is never locked: it never
// changes. The clock after the locks (T1).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { audit, idempotencyKey, outbox, requestHash, runCommand, type Outcome, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { currentPhotos, intentRows, productOf, requirementsOf } from "./intents.ts";
import { branchState, offerRows, standings, type BranchState, type OfferRow } from "./offer-states.ts";
import { standing } from "./offers.ts";
import { stateAt } from "./request-state.ts";
import { branchOf } from "./reservations.ts";
import { send } from "./respond.ts";
import { PREVIEW_MINUTES } from "./studio-geography.ts";
import { studioActor } from "./studio-verification.ts";
import { operatorOf } from "./operators.ts";
import { signPrivatePhotos } from "./photos.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, later, pgInstant } from "./time/instants.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

type Verdict = "dismissed" | "removed";

const us = (tx: postgres.TransactionSql, column: postgres.PendingQuery<postgres.Row[]>) =>
  tx`(EXTRACT(EPOCH FROM ${column}) * 1000000)::int8::text`;

const instant = (micros: string) => contractInstant(fromMicros(micros) ?? 0n);

/** Code-point order, as the database's `COLLATE "C"`. */
const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Whether a branch reported the request, at any time: Studio reads requests only through their reports. */
async function reported(tx: postgres.TransactionSql, intentId: string): Promise<boolean> {
  const [row] = await tx`SELECT 1 FROM app.intent_report WHERE intent_id = ${intentId} LIMIT 1`;
  return row !== undefined;
}

// ---- The request's offers, threads and reservations.

/** An offer on the request with its state for its branch now (./offer-states.ts `branchState`). */
interface Placed {
  readonly row: OfferRow;
  readonly state: BranchState;
}

/** The offers `rest` selects, each with its state for its branch at `now`, by branch name, then id. */
async function placedOffers(
  tx: postgres.TransactionSql,
  rest: postgres.PendingQuery<postgres.Row[]>,
  now: ServerNow,
): Promise<Placed[]> {
  const rows = await offerRows(tx, rest, now);
  const standing = await standings(tx, rows);
  return rows
    .map((row) => ({ row, state: branchState(row, now, standing.get(row.id)) }))
    .sort((a, b) => byCodePoint(a.row.branch_name, b.row.branch_name) || byCodePoint(a.row.id, b.row.id));
}

/** The contract's StudioIntentOffer: the branch and its total, never the buyer's budget (T8). */
const studioOfferOf = ({ row, state }: Placed) => ({
  id: row.id,
  branch: branchOf(row),
  state,
  total_xof: row.total_xof,
});

/** An offer a removal suspends: one its branch reads sent or to reconfirm, still before the buyer. */
const OPEN: ReadonlySet<BranchState> = new Set(["sent", "to_reconfirm"]);

/** An offer Studio lists: any not withdrawn, expired or declined (the contract's StudioIntent.offers). */
const LISTED: ReadonlySet<BranchState> = new Set(["sent", "to_reconfirm", "reserved", "ended"]);

/**
 * A request no removal can touch, as stored: removed already; closed by its buyer or fulfilled at the counter,
 * each out of every queue and kept as it ended (0023's `keep_intent`), its history kept as it is (spec §19). An
 * expired request stays removable: its buyer can renew it.
 */
const ENDED: ReadonlySet<string> = new Set(["removed", "closed", "fulfilled"]);

/** What removing the request would do at `now` (the contract's StudioIntentEffect), with the offers it suspends. */
interface Effect {
  readonly offers: Placed[];
  readonly offers_suspended: number;
  readonly threads_read_only: number;
  readonly reservations_kept: number;
}

/**
 * What removing the request does at `now`: its open offers (`OPEN`); its threads open to their branch now, as
 * ./threads.ts reads them (`standing`: the branch's lead open); its reservations held now (reserved, before
 * their deadline or held by a case), which it keeps.
 */
async function effectOf(tx: postgres.TransactionSql, intentId: string, now: ServerNow): Promise<Effect> {
  const offers = (await placedOffers(tx, tx`o.intent_id = ${intentId}`, now)).filter((each) => OPEN.has(each.state));
  const threads = await tx<{ branch_id: string }[]>`
    SELECT branch_id FROM app.thread WHERE intent_id = ${intentId} ORDER BY branch_id COLLATE "C"
  `;
  let open = 0;
  for (const thread of threads) {
    if (typeof (await standing(tx, thread.branch_id, intentId, now)) === "object") open += 1;
  }
  const at = pgInstant(now.epochMicroseconds);
  const [held] = await tx<{ count: number }[]>`
    SELECT count(*)::int4 AS count FROM app.reservation
    WHERE intent_id = ${intentId} AND state = 'reserved' AND (on_hold OR deadline > ${at})
  `;
  return {
    offers,
    offers_suspended: offers.length,
    threads_read_only: open,
    reservations_kept: held?.count ?? 0,
  };
}

const appliedOf = (effect: Pick<Effect, "offers_suspended" | "threads_read_only" | "reservations_kept">) => ({
  offers_suspended: effect.offers_suspended,
  threads_read_only: effect.threads_read_only,
  reservations_kept: effect.reservations_kept,
});

// ---- Decisions.

interface DecisionRow {
  readonly id: string;
  readonly intent_id: string;
  readonly outcome: Verdict;
  readonly reason: string;
  readonly decided_by: string;
  readonly decider_name: string | null;
  readonly decided_us: string;
  readonly reports_decided: number;
  readonly offers_suspended: number | null;
  readonly threads_read_only: number | null;
  readonly reservations_kept: number | null;
  readonly offer_ids: string[] | null;
}

/** The decisions `rest` selects (a fragment after `WHERE`, on the decision `d`, with its order). */
function decisionRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>) {
  return tx<DecisionRow[]>`
    SELECT d.id, d.intent_id, d.outcome, d.reason, d.decided_by, o.display_name AS decider_name,
           ${us(tx, tx`d.decided_at`)} AS decided_us, d.reports_decided, d.offers_suspended, d.threads_read_only,
           d.reservations_kept, d.offer_ids::text[] AS offer_ids
    FROM app.intent_decision d LEFT JOIN app.app_user o ON o.id = d.decided_by
    WHERE ${rest}
  `;
}

/**
 * The contract's StudioIntentDecision: for a removal, what it applied and the offers it suspended, each as its
 * branch reads it at `now` (ended, FQ69; reserved, one sold before its request was opened again).
 */
async function decisionOf(
  tx: postgres.TransactionSql,
  row: DecisionRow,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const base = {
    id: row.id,
    intent_id: row.intent_id,
    outcome: row.outcome,
    reason: row.reason,
    by: operatorOf(row.decided_by, row.decider_name),
    decided_at: instant(row.decided_us),
    reports_decided: row.reports_decided,
  };
  if (
    row.outcome !== "removed" ||
    row.offer_ids === null ||
    row.offers_suspended === null ||
    row.threads_read_only === null ||
    row.reservations_kept === null
  ) {
    return base;
  }
  const suspended =
    row.offer_ids.length === 0 ? [] : await placedOffers(tx, tx`o.id = ANY(${row.offer_ids}::text[])`, now);
  return {
    ...base,
    applied: appliedOf({
      offers_suspended: row.offers_suspended,
      threads_read_only: row.threads_read_only,
      reservations_kept: row.reservations_kept,
    }),
    suspended_offers: suspended.map(studioOfferOf),
  };
}

async function decisionAnswer(
  tx: postgres.TransactionSql,
  decisionId: string,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const [row] = await decisionRows(tx, tx`d.id = ${decisionId}`);
  if (row === undefined) throw new Error("studio-requests: a decision went missing in its own transaction");
  return decisionOf(tx, row, now);
}

// ---- The queue.

interface QueueRow {
  readonly intent_id: string;
  readonly open: boolean;
  readonly reports: number;
  readonly reasons: string[];
  readonly first_us: string;
  readonly buyer: string;
  readonly outcome: Verdict | null;
}

/** The queue's order on a reported request `q`: those with a report not decided first, then by its first report, then id. */
const QUEUE_ORDER = (tx: postgres.TransactionSql) => tx`
  (CASE WHEN q.open THEN 0 ELSE 1 END), (EXTRACT(EPOCH FROM q.first_at) * 1000000)::int8,
  q.intent_id COLLATE "C"`;

/**
 * The queue's cursor: the last request served and whether it had a report open then (`o.` or `d.` before its
 * id), so a decision between two pages never moves the page's place and skips the open ones after it. The
 * contract's cursor is opaque.
 */
const cursorOf = (row: Pick<QueueRow, "intent_id" | "open">) => `${row.open ? "o" : "d"}.${row.intent_id}`;

/**
 * The reported requests after `cursor` in the queue (QUEUE_ORDER), as a fragment in an object (a fragment is a
 * query, which an async function's return would run), or `invalid` for a cursor that isn't one of `cursorOf`'s
 * naming a reported request.
 */
async function afterCursor(
  tx: postgres.TransactionSql,
  cursor: string | undefined,
): Promise<{ readonly after: postgres.PendingQuery<postgres.Row[]> } | { readonly invalid: "cursor" }> {
  if (cursor === undefined) return { after: tx`true` };
  const parsed = /^([od])\.(.+)$/u.exec(cursor);
  const id = parsed?.[2];
  if (parsed === null || id === undefined || !ID.test(id)) return { invalid: "cursor" };
  const [from] = await tx<{ first_us: string | null }[]>`
    SELECT ${us(tx, tx`min(created_at)`)} AS first_us FROM app.intent_report WHERE intent_id = ${id}
  `;
  if (from === undefined || from.first_us === null) return { invalid: "cursor" };
  return {
    after: tx`(${QUEUE_ORDER(tx)}) > (${parsed[1] === "o" ? 0 : 1}::int4, ${from.first_us}::int8, ${id}::text COLLATE "C")`,
  };
}

/** The queue's rows `rest` selects (a fragment after `WHERE`, on the reported request `q`, with order and limit). */
function queueRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>) {
  return tx<QueueRow[]>`
    SELECT q.intent_id, q.open, q.reports, q.reasons::text[] AS reasons, ${us(tx, tx`q.first_at`)} AS first_us,
           u.reference AS buyer,
           (SELECT d.outcome FROM app.intent_decision d WHERE d.intent_id = q.intent_id
            ORDER BY d.decided_at DESC, d.id COLLATE "C" DESC LIMIT 1) AS outcome
    FROM (SELECT x.intent_id, bool_or(x.decision_id IS NULL) AS open, count(*)::int4 AS reports,
                 array_agg(DISTINCT x.reason ORDER BY x.reason) AS reasons, min(x.created_at) AS first_at
          FROM app.intent_report x GROUP BY x.intent_id) q
    JOIN app.intent i ON i.id = q.intent_id
    JOIN app.app_user u ON u.id = i.user_id
    WHERE ${rest}
  `;
}

/**
 * S05 / Demandes (listStudioIntentReports), for support and admin: one row per reported request, those with a
 * report not decided first, then the decided ones, each by its first report, then id; one state's or one
 * zone's (a zone the request reaches) when asked. Each row: the product's title, condition and quantity, the
 * buyer by their account reference alone (T13), its reports' reasons and count, and once decided the last
 * decision's outcome. Never the budget (T8).
 */
export async function listStudioIntentReports(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { state?: string; zone_id?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioIntentReports", now);
    if ("refusal" in operator) return operator;
    const cursor = await afterCursor(tx, query.cursor);
    if ("invalid" in cursor) return cursor;
    const { after } = cursor;
    const state = query.state === undefined ? tx`true` : query.state === "open" ? tx`q.open` : tx`NOT q.open`;
    const zone =
      query.zone_id === undefined
        ? tx`true`
        : tx`EXISTS (SELECT 1 FROM app.intent_zone z WHERE z.intent_id = q.intent_id AND z.zone_id = ${query.zone_id})`;
    const rows = await queueRows(
      tx,
      tx`${state} AND ${zone} AND ${after} ORDER BY ${QUEUE_ORDER(tx)} LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const ids = shown.map((row) => row.intent_id);
    const terms = new Map(
      (ids.length === 0 ? [] : await intentRows(tx, tx`i.id = ANY(${ids}::text[])`)).map((row) => [row.id, row]),
    );
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map((row) => {
          const intent = terms.get(row.intent_id);
          if (intent === undefined) throw new Error("studio-requests: a reported request went missing");
          return {
            intent_id: row.intent_id,
            title: productOf(intent, deps)["title"],
            condition: intent.condition,
            quantity: intent.quantity,
            buyer: row.buyer,
            reasons: row.reasons,
            reports: row.reports,
            state: row.open ? "open" : "decided",
            ...(row.open || row.outcome === null ? {} : { outcome: row.outcome }),
            first_reported_at: instant(row.first_us),
          };
        }),
        ...(last === undefined ? {} : { next_cursor: cursorOf(last) }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioIntentReportPage", answer.page);
}

// ---- A reported request.

interface ReportRow {
  readonly id: string;
  readonly open: boolean;
  readonly reason: string;
  readonly note: string | null;
  readonly received_us: string;
  readonly branch_id: string;
  readonly merchant_id: string;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
}

/**
 * The contract's StudioIntent at `now`, its photos by id (signed after the transaction, `signPrivatePhotos`, T14):
 * never the budget (T8); the buyer by their account reference.
 */
async function studioIntentOf(
  tx: postgres.TransactionSql,
  deps: Pick<Deps, "storage">,
  intentId: string,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const [row] = await intentRows(tx, tx`i.id = ${intentId}`);
  if (row === undefined) throw new Error("studio-requests: a reported request went missing");
  const [buyer] = await tx<{ reference: string }[]>`SELECT reference FROM app.app_user WHERE id = ${row.user_id}`;
  if (buyer === undefined) throw new Error("studio-requests: a request without its buyer");
  const reports = await tx<ReportRow[]>`
    SELECT x.id, x.decision_id IS NULL AS open, x.reason, x.note, ${us(tx, tx`x.created_at`)} AS received_us,
           b.id AS branch_id, b.merchant_id, b.name AS branch_name, z.id AS zone_id, z.name AS zone_name
    FROM app.intent_report x JOIN app.branch b ON b.id = x.branch_id JOIN app.zone z ON z.id = b.zone_id
    WHERE x.intent_id = ${intentId}
    ORDER BY x.created_at, x.id COLLATE "C"
  `;
  const offers = (await placedOffers(tx, tx`o.intent_id = ${intentId}`, now)).filter((each) => LISTED.has(each.state));
  const [counted] = await tx<{ threads: number; reservations: number }[]>`
    SELECT (SELECT count(*)::int4 FROM app.thread WHERE intent_id = ${intentId}) AS threads,
           (SELECT count(*)::int4 FROM app.reservation WHERE intent_id = ${intentId}) AS reservations
  `;
  const decisions = await decisionRows(
    tx,
    tx`d.intent_id = ${intentId} ORDER BY d.decided_at DESC, d.id COLLATE "C" DESC`,
  );
  // The zones it reaches by name alone, so Studio can't tell which were its buyer's Mes zones (T13).
  const zones = await tx<{ id: string; name: string }[]>`
    SELECT z.id, z.name FROM app.intent_zone iz JOIN app.zone z ON z.id = iz.zone_id
    WHERE iz.intent_id = ${intentId}
    ORDER BY z.name COLLATE app.fr, z.id COLLATE "C"
  `;
  const expires = fromMicros(row.expires_us) ?? 0n;
  return {
    id: row.id,
    state: stateAt(row, now),
    buyer: buyer.reference,
    product: productOf(row, deps),
    requirements: requirementsOf(row),
    condition: row.condition,
    quantity: row.quantity,
    zones: zones.map((zone) => ({ id: zone.id, name: zone.name })),
    description: row.description,
    accepts_alternatives: row.accepts_alternatives,
    warranty: row.warranty,
    photos: (await currentPhotos(tx, intentId)).map((id) => ({ id })),
    reports: reports.map((report) => ({
      id: report.id,
      state: report.open ? "open" : "decided",
      branch: branchOf(report),
      reason: report.reason,
      ...(report.note === null ? {} : { note: report.note }),
      received_at: instant(report.received_us),
    })),
    offers: offers.map(studioOfferOf),
    threads: counted?.threads ?? 0,
    reservations: counted?.reservations ?? 0,
    decisions: await Promise.all(decisions.map((decision) => decisionOf(tx, decision, now))),
    expires_at: contractInstant(expires),
    created_at: contractInstant(fromMicros(row.created_us) ?? 0n),
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/** The photos of a StudioIntent, for signing after the transaction. */
const photosIn = (value: Record<string, unknown>) => value["photos"] as Record<string, unknown>[];

/**
 * S05 / Demande (getStudioIntent), for support and admin: a request someone reported, as `studioIntentOf` reads
 * it; one no one reported, or none, NOT_FOUND (T7). Its photos signed after the transaction (T14).
 */
export async function getStudioIntent(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { intent_id: intentId } = request.params as { intent_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "getStudioIntent", now);
    if ("refusal" in operator) return operator;
    if (!(await reported(tx, intentId))) return { refusal: "NOT_FOUND" as const };
    return { value: await studioIntentOf(tx, deps, intentId, now), now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  await signPrivatePhotos(deps, photosIn(answer.value), answer.now);
  return send(reply, 200, "studio", "StudioIntent", answer.value);
}

// ---- The preview.

/**
 * Previews removing a reported request (previewStudioIntentRemoval; ux §19), for support and admin: the policy
 * before anything is looked up; a request no one reported NOT_FOUND naming `intent_id`; one removed, closed by
 * its buyer or fulfilled at the counter (`ENDED`), STATE_CONFLICT; otherwise what removing it
 * does at the server's clock (`effectOf`), kept as the operator's own preview for PREVIEW_MINUTES. Takes no
 * lock: the removal checks it all again under the request's.
 */
export async function previewStudioIntentRemoval(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { intent_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "previewStudioIntentRemoval", now);
    if ("refusal" in operator) return operator;
    if (!(await reported(tx, body.intent_id))) return { refusal: "NOT_FOUND" as const, facts: { param: "intent_id" } };
    const [intent] = await tx<{ state: string; buyer: string }[]>`
      SELECT i.state, u.reference AS buyer FROM app.intent i JOIN app.app_user u ON u.id = i.user_id
      WHERE i.id = ${body.intent_id}
    `;
    if (intent === undefined) throw new Error("studio-requests: a reported request went missing");
    if (ENDED.has(intent.state)) return { refusal: "STATE_CONFLICT" as const };
    const effect = await effectOf(tx, body.intent_id, now);
    const id = newId("prv");
    const expires = later(now, PREVIEW_MINUTES * 60_000);
    await tx`
      INSERT INTO app.intent_removal_preview (id, operator_id, intent_id, offers_suspended, threads_read_only,
                                              reservations_kept, offer_ids, created_at, expires_at)
      VALUES (${id}, ${operator.userId}, ${body.intent_id}, ${effect.offers_suspended}, ${effect.threads_read_only},
              ${effect.reservations_kept}, ${effect.offers.map((each) => each.row.id).sort(byCodePoint)}::app.id[],
              ${pgInstant(now.epochMicroseconds)}, ${pgInstant(expires)})
    `;
    return {
      value: {
        preview_id: id,
        intent_id: body.intent_id,
        buyer: intent.buyer,
        offers: effect.offers.map(studioOfferOf),
        effect: appliedOf(effect),
        expires_at: contractInstant(expires),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, "facts" in answer ? answer.facts : undefined);
  return send(reply, 200, "studio", "StudioIntentRemovalPreview", answer.value);
}

// ---- A decision's receipt.

/** The receipt of a decision, or the refusal to answer at once when there's no key (`refusal` asked first). */
async function decisionReceipt(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: string,
  refusal: (tx: postgres.TransactionSql) => Promise<Refusing>,
) {
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(refusal);
    if (refused) return { answered: await problem(reply, refused.refusal, refused.facts) };
    return { answered: await problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" }) };
  }
  const actor = request.authenticated?.actor;
  return {
    receipt: {
      callerId: actor?.kind === "studio" ? actor.userId : "",
      operationId,
      key,
      hash: requestHash(request.method, request.url, request.body),
      mayReplay: refusal,
    },
  };
}

/** The request `FOR NO KEY UPDATE`, as stored (ADR-042's request; no report lands while it's held). */
async function lockRequest(tx: postgres.TransactionSql, intentId: string): Promise<{ state: string } | undefined> {
  const [row] = await tx<{ state: string }[]>`
    SELECT state FROM app.intent WHERE id = ${intentId} FOR NO KEY UPDATE
  `;
  return row;
}

/** The request's reports not decided, under its lock, each `FOR UPDATE`, the oldest first (then id). */
async function openReports(tx: postgres.TransactionSql, intentId: string): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    SELECT id FROM app.intent_report WHERE intent_id = ${intentId} AND decision_id IS NULL
    ORDER BY created_at, id COLLATE "C" FOR UPDATE
  `;
  return rows.map((row) => row.id);
}

/** The most reports one dismissal names (the contract's StudioIntentDismissal.report_ids). */
const DISMISSED_AT_ONCE = 50;

// ---- Dismissing.

/**
 * Dismisses a request's open reports (dismissStudioIntentReports; spec §19), an admin's, as one command (T54):
 * the receipt; the policy, then the request reported (NOT_FOUND if not) before anything else; the request `FOR
 * NO KEY UPDATE`, then its open reports; the clock and the policy after them (T1). Removed, or open reports not
 * exactly those named (none open, one came since, one named decided), STATE_CONFLICT; past DISMISSED_AT_ONCE
 * open reports, exactly the oldest DISMISSED_AT_ONCE of them, so no number of reports keeps a request in the
 * queue for good (the rest dismissed in turn, or decided by a removal). Then the decision, the
 * reports decided by it, and the audit row with the reason; the request stays as it is, and no one is told.
 * A retry with the key answers the decision it made, to an admin.
 */
export async function dismissStudioIntentReports(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { intent_id: intentId } = request.params as { intent_id: string };
  const body = request.body as { report_ids: string[]; reason: string };
  const operationId = "dismissStudioIntentReports";
  const refusal = async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const operator = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    return (await reported(tx, intentId)) ? undefined : { refusal: "NOT_FOUND" };
  };
  const prepared = await decisionReceipt(deps, request, reply, operationId, refusal);
  if ("answered" in prepared) return prepared.answered;
  return runCommand(deps, reply, prepared.receipt, async (tx): Promise<Outcome> => {
    const refused = await refusal(tx);
    if (refused) return refused;
    const intent = await lockRequest(tx, intentId);
    if (intent === undefined) throw new Error("studio-requests: a reported request went missing");
    const open = await openReports(tx, intentId);
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    const named = [...body.report_ids].sort(byCodePoint);
    const deciding = open.slice(0, DISMISSED_AT_ONCE).sort(byCodePoint);
    if (intent.state === "removed" || deciding.length === 0 || named.join(" ") !== deciding.join(" ")) {
      return { refusal: "STATE_CONFLICT" };
    }
    const id = newId("dec");
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      INSERT INTO app.intent_decision (id, intent_id, outcome, reason, decided_by, decided_at, reports_decided)
      VALUES (${id}, ${intentId}, 'dismissed', ${body.reason}, ${operator.userId}, ${at}, ${deciding.length})
    `;
    await tx`UPDATE app.intent_report SET decision_id = ${id} WHERE id = ANY(${deciding}::app.id[])`;
    await audit(tx, {
      actorId: operator.userId,
      action: "intent_reports.dismiss",
      targetType: "intent",
      targetId: intentId,
      reason: body.reason,
      requestId: request.id,
      now,
    });
    const value = await decisionAnswer(tx, id, now);
    return { ok: { status: 201, audience: "studio", schema: "StudioIntentDecision", value, now } };
  });
}

// ---- Removing.

interface PreviewRow {
  readonly intent_id: string;
  readonly offers_suspended: number;
  readonly threads_read_only: number;
  readonly reservations_kept: number;
  readonly offer_ids: string[];
  readonly created_us: string;
  readonly expires_us: string;
}

/** The operator's own preview, or none (another operator's reads as none, T7). */
async function previewOf(
  tx: postgres.TransactionSql,
  previewId: string,
  operatorId: string,
): Promise<PreviewRow | undefined> {
  const [row] = await tx<PreviewRow[]>`
    SELECT intent_id, offers_suspended, threads_read_only, reservations_kept, offer_ids::text[] AS offer_ids,
           ${us(tx, tx`created_at`)} AS created_us, ${us(tx, tx`expires_at`)} AS expires_us
    FROM app.intent_removal_preview WHERE id = ${previewId} AND operator_id = ${operatorId}
  `;
  return row;
}

/**
 * Removes a reported request as previewed (removeStudioIntent; spec §19; FQ69, FQ74), an admin's, as one
 * command (T54): the receipt; the policy, then the operator's own preview (another's, or none, NOT_FOUND naming
 * `preview_id`) before anything else; the request `FOR NO KEY UPDATE`, then its open reports; the clock and the
 * policy after them (T1). PREVIEW_STALE once the preview expired, the request ended since (`ENDED`), or
 * what it would do moved (`effectOf`: the counts or the offers). Then the request `removed`, one version up:
 * every branch's lead, offer and thread read it so (FQ69), its buyer reads it removed (FQ74), its reservations
 * stay; the decision with what it applied, every open report decided by it, the audit row with the reason, and
 * `intent.removed` with the request's id alone (T46). A retry with the key answers the removal it made, to an
 * admin.
 */
export async function removeStudioIntent(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { preview_id: string; reason: string };
  const operationId = "removeStudioIntent";
  const found = async (
    tx: postgres.TransactionSql,
  ): Promise<Exclude<Refusing, undefined> | { preview: PreviewRow }> => {
    const operator = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const preview = await previewOf(tx, body.preview_id, operator.userId);
    return preview === undefined ? ({ refusal: "NOT_FOUND", facts: { param: "preview_id" } } as const) : { preview };
  };
  const refusal = async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const first = await found(tx);
    return "refusal" in first ? first : undefined;
  };
  const prepared = await decisionReceipt(deps, request, reply, operationId, refusal);
  if ("answered" in prepared) return prepared.answered;
  return runCommand(deps, reply, prepared.receipt, async (tx): Promise<Outcome> => {
    const first = await found(tx);
    if ("refusal" in first) return first;
    const { preview } = first;
    const intentId = preview.intent_id;
    const intent = await lockRequest(tx, intentId);
    if (intent === undefined) throw new Error("studio-requests: a previewed request went missing");
    const open = await openReports(tx, intentId);
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    const made = fromMicros(preview.created_us) ?? 0n;
    const expires = fromMicros(preview.expires_us) ?? 0n;
    if (now.epochMicroseconds < made || now.epochMicroseconds >= expires) return { refusal: "PREVIEW_STALE" };
    if (ENDED.has(intent.state)) return { refusal: "PREVIEW_STALE" };
    const effect = await effectOf(tx, intentId, now);
    const offerIds = effect.offers.map((each) => each.row.id).sort(byCodePoint);
    const previewed = [...preview.offer_ids].sort(byCodePoint);
    if (
      effect.offers_suspended !== preview.offers_suspended ||
      effect.threads_read_only !== preview.threads_read_only ||
      effect.reservations_kept !== preview.reservations_kept ||
      offerIds.join(" ") !== previewed.join(" ")
    ) {
      return { refusal: "PREVIEW_STALE" };
    }
    const at = pgInstant(now.epochMicroseconds);
    const [removed] = await tx<{ version: number }[]>`
      UPDATE app.intent SET state = 'removed', reserved_until = NULL, version = version + 1, updated_at = ${at}
      WHERE id = ${intentId}
      RETURNING version
    `;
    if (removed === undefined) throw new Error("studio-requests: a locked request went missing");
    const id = newId("dec");
    await tx`
      INSERT INTO app.intent_decision (id, intent_id, outcome, reason, decided_by, decided_at, reports_decided,
                                       preview_id, offers_suspended, threads_read_only, reservations_kept, offer_ids)
      VALUES (${id}, ${intentId}, 'removed', ${body.reason}, ${operator.userId}, ${at}, ${open.length},
              ${body.preview_id}, ${preview.offers_suspended}, ${preview.threads_read_only},
              ${preview.reservations_kept}, ${previewed}::app.id[])
    `;
    if (open.length > 0) await tx`UPDATE app.intent_report SET decision_id = ${id} WHERE id = ANY(${open}::app.id[])`;
    await audit(tx, {
      actorId: operator.userId,
      action: "intent.remove",
      targetType: "intent",
      targetId: intentId,
      reason: body.reason,
      requestId: request.id,
      now,
    });
    await outbox(tx, {
      type: "intent.removed",
      aggregateType: "intent",
      aggregateId: intentId,
      aggregateVersion: removed.version,
      requestId: request.id,
      now,
      payload: { intent_id: intentId },
    });
    const value = await decisionAnswer(tx, id, now);
    return { ok: { status: 201, audience: "studio", schema: "StudioIntentDecision", value, now } };
  });
}
