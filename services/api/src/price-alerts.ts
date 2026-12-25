// Mes alertes (the contract's listMyPriceAlerts, createPriceAlert, updatePriceAlert and deletePriceAlert; B25; spec
// §6, §20; ux §15; T1, T2, T7, T8, T46, T54, T64; FQ112, FQ113; ADR-071; A12; docs/plans/stage-3-alerts.md).
//
// A buyer waits for one followed pack's price, in the zones they choose, for 30 days. It holds no unit and asks
// no shop, and its target is the buyer's alone (T8): no other answer, event or log carries it. What reaches it is
// decided at each read by the rule the comparison uses (./authz/prices.ts), so the two never disagree. The worker
// records which amounts reached it (./price-alert-jobs.ts), for Stage 5's notifications; nothing here sends.
//
// Locks, in ADR-071's order: the account, which counts its alerts, so two made at once are counted one after the
// other; the geography's, shared, when zones are named; then the alert.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { atOneTime, packCompared, pricesAhead, pricesCounted, type Lines } from "./authz/prices.ts";
import { variantCard, versionOf, type VersionJson } from "./catalog-entries.ts";
import { idempotencyKey, ifMatch, lockGeography, requestHash, runCommand, type Outcome } from "./command.ts";
import { dailyPrice, priceJson, type PriceJson } from "./daily-prices.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { jobDue } from "./jobs.ts";
import { allowed, type Refused } from "./pro.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** How long an alert watches before it's renewed (FQ113's default). */
const WATCHED_US = 30n * 86_400_000_000n;
/** How many alerts an account keeps, expired and paused ones included (FQ113's default). */
const MOST = 10;
const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };

interface AlertBody {
  readonly variant_id: string;
  readonly target_xof: number;
  readonly zone_ids: readonly string[];
}
type AlertChange = Partial<Pick<AlertBody, "target_xof" | "zone_ids">> & {
  readonly paused?: boolean;
  readonly renew?: true;
};

// ---- Reading.

interface AlertJson {
  readonly id: string;
  readonly version: number;
  readonly pack: string;
  readonly published: VersionJson;
  readonly target_xof: number;
  readonly zones: { readonly id: string; readonly name: string }[];
  readonly state: "active" | "paused" | "expired" | "not_followed";
  readonly expires_us: string;
  readonly reached: PriceJson | null;
}

/**
 * The buyer's alerts, or the one named, as they stand at one time of the server's clock (T1, T2): those reached
 * first, then the last made, then id. A price reaches an active one when it counts now in a zone it watches, at
 * or under its target; the lowest is shown. One statement, made once more when a shop said something since its
 * time was read.
 */
async function read(
  deps: Deps,
  tx: Tx,
  userId: string,
  first: ServerNow,
  alertId?: string,
): Promise<{ readonly rows: AlertJson[]; readonly now: ServerNow }> {
  const lines: Lines = {
    branches: tx`ARRAY(SELECT b.id FROM app.branch b JOIN zone z ON z.zone_id = b.zone_id)`,
    variants: tx`ARRAY(SELECT m.pack FROM mine m WHERE m.state = 'active')`,
  };
  const { answer, now } = await atOneTime(deps.clock, tx, first, async (at) => {
    const time = pgInstant(at.epochMicroseconds);
    const rows = await tx<{ ahead: boolean; alert: AlertJson | null }[]>`
      WITH mine AS MATERIALIZED (
        SELECT a.id, a.version, a.pack, a.target_xof, a.created_at, a.expires_at,
               CASE WHEN NOT ${packCompared(tx, tx`a.pack`)} THEN 'not_followed'
                    WHEN a.expires_at <= ${time} THEN 'expired'
                    WHEN a.paused THEN 'paused'
                    ELSE 'active' END AS state
        FROM (SELECT p.*, app.variant_now(p.variant_id) AS pack FROM app.price_alert p
              WHERE p.user_id = ${userId} ${alertId === undefined ? tx`` : tx`AND p.id = ${alertId}`}) a
      ),
      zone AS MATERIALIZED (
        SELECT z.alert_id, z.zone_id FROM app.price_alert_zone z JOIN mine m ON m.id = z.alert_id AND m.state = 'active'
      ),
      price AS MATERIALIZED (SELECT * FROM ${pricesCounted(tx, lines, at)}),
      reached AS (
        SELECT DISTINCT ON (m.id) m.id AS alert_id, p.id
        FROM mine m JOIN price p ON p.variant_id = m.pack AND p.amount_xof <= m.target_xof
        JOIN app.branch b ON b.id = p.branch_id JOIN zone z ON z.alert_id = m.id AND z.zone_id = b.zone_id
        WHERE m.state = 'active'
        ORDER BY m.id, p.amount_xof, p.confirmed_at DESC, p.id COLLATE "C"
      )
      SELECT ${pricesAhead(tx, lines, at)} AS ahead, alert.alert
      FROM (VALUES (1)) AS always (one)
      LEFT JOIN LATERAL (
        SELECT m.id, m.created_at, r.id IS NOT NULL AS is_reached, pg_catalog.jsonb_build_object(
          'id', m.id, 'version', m.version, 'pack', m.pack, 'published', published.version,
          'target_xof', m.target_xof, 'state', m.state,
          'expires_us', (EXTRACT(EPOCH FROM m.expires_at) * 1000000)::int8::text,
          'zones', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', n.id, 'name', n.name)
                                                ORDER BY n.name COLLATE app.fr, n.id COLLATE "C")
                    FROM app.price_alert_zone z JOIN app.zone n ON n.id = z.zone_id WHERE z.alert_id = m.id),
          'reached', (SELECT ${priceJson(tx)}
                      FROM price q JOIN app.branch b ON b.id = q.branch_id JOIN app.zone z ON z.id = b.zone_id
                      WHERE q.id = r.id)) AS alert
        FROM mine m
        CROSS JOIN LATERAL (${versionOf(tx, tx`m.pack`, "published")}) published
        LEFT JOIN reached r ON r.alert_id = m.id
      ) alert ON true
      ORDER BY alert.is_reached DESC, alert.created_at DESC, alert.id COLLATE "C"
    `;
    return { rows, ahead: rows[0]?.ahead === true };
  });
  return { rows: answer.rows.flatMap((row) => (row.alert === null ? [] : [row.alert])), now };
}

/** One alert as its buyer reads it (the contract's PriceAlert). */
function alertOf(deps: Deps, row: AlertJson): Record<string, unknown> {
  const expires = fromMicros(row.expires_us);
  if (expires === null) throw new Error("price-alerts: an alert without its end");
  return {
    id: row.id,
    version: row.version,
    variant: variantCard(row.pack, row.published, deps.storage),
    target_xof: row.target_xof,
    zones: row.zones,
    state: row.state,
    expires_at: contractInstant(expires),
    ...(row.reached === null ? {} : { reached: dailyPrice(row.reached) }),
  };
}

/** Every alert the buyer keeps, in one answer (listMyPriceAlerts; B25). */
export async function listMyPriceAlerts(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const { rows, now } = await read(deps, tx, who.person.userId, who.now);
    return {
      items: rows.map((row) => alertOf(deps, row)),
      limit: MOST,
      server_time: contractInstant(now.epochMicroseconds),
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "PriceAlertList", answer);
}

// ---- Making, changing and deleting.

/** Whether every zone named is open: ZONE_NOT_ACTIVE naming `zone_ids` otherwise, as for one that isn't there. */
export async function zonesOpen(tx: Tx, zoneIds: readonly string[]): Promise<Refused | undefined> {
  const [row] = await tx<{ open: number }[]>`
    SELECT pg_catalog.count(*)::int4 AS open FROM app.zone z JOIN app.locality l ON l.id = z.locality_id
    WHERE z.id = ANY(${zoneIds as string[]}) AND z.active AND l.active
  `;
  return row?.open === zoneIds.length ? undefined : { refusal: "ZONE_NOT_ACTIVE", facts: { param: "zone_ids" } };
}

const compared = async (tx: Tx, variantId: string): Promise<boolean> => {
  const [row] = await tx<{ compared: boolean }[]>`SELECT ${packCompared(tx, tx`${variantId}`)} AS compared`;
  return row?.compared === true;
};

const watch = (tx: Tx, alertId: string, zoneIds: readonly string[]) => tx`
  INSERT INTO app.price_alert_zone (alert_id, zone_id)
  SELECT ${alertId}, z.id FROM pg_catalog.unnest(${zoneIds as string[]}::text[]) AS z (id)
`;

/** The alert as the command left it, with a price that reaches it already (the contract's PriceAlertResult). */
async function answered(
  deps: Deps,
  tx: Tx,
  status: 200 | 201,
  userId: string,
  alertId: string,
  at: ServerNow,
): Promise<Outcome> {
  const { rows, now } = await read(deps, tx, userId, at, alertId);
  const [row] = rows;
  if (row === undefined) throw new Error("price-alerts: an alert just written isn't there");
  const value = { alert: alertOf(deps, row), server_time: contractInstant(now.epochMicroseconds) };
  return { ok: { status, audience: "self", schema: "PriceAlertResult", value, now } };
}

/**
 * Waits for a pack's price (createPriceAlert; B25; spec §20), as one command (T54): the account locked, then the
 * clock and the policy again, then the refusals, each leaving nothing written: a pack Le Prix du Jour doesn't
 * compare, NOT_FOLLOWED; a zone that isn't open, ZONE_NOT_ACTIVE; an alert already on the pack, or the most an
 * account keeps, STATE_CONFLICT. The prices there already are matched by the worker once this is kept.
 */
export async function createPriceAlert(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const asked = request.body as AlertBody;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  const before = await deps.sql.begin((tx) => allowed(deps, tx, request, { action: "app.call" }, false));
  if ("refusal" in before) return problem(reply, before.refusal, before.facts);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: before.person.userId,
    operationId: "createPriceAlert",
    key,
    hash: requestHash(request.method, request.url, asked),
    mayReplay: async (tx: Tx) => {
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      return "refusal" in who ? who : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    await tx`SELECT 1 FROM app.app_user WHERE id = ${before.person.userId} FOR NO KEY UPDATE`;
    await lockGeography(tx, "shared");
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const { userId } = who.person;
    if (!(await compared(tx, asked.variant_id))) return { refusal: "NOT_FOLLOWED" };
    const closed = await zonesOpen(tx, asked.zone_ids);
    if (closed) return closed;
    const [kept] = await tx<{ all: number; same: boolean }[]>`
      SELECT pg_catalog.count(*)::int4 AS all,
             COALESCE(pg_catalog.bool_or(app.variant_now(variant_id) = ${asked.variant_id}), false) AS same
      FROM app.price_alert WHERE user_id = ${userId}
    `;
    if (kept === undefined) throw new Error("price-alerts: a count answered nothing");
    if (kept.same || kept.all >= MOST) return { refusal: "STATE_CONFLICT" };
    const id = newId("pal");
    const at = pgInstant(who.now.epochMicroseconds);
    await tx`
      INSERT INTO app.price_alert (id, version, user_id, variant_id, target_xof, paused, created_at, updated_at,
                                   renewed_at, expires_at)
      VALUES (${id}, 1, ${userId}, ${asked.variant_id}, ${asked.target_xof}, false, ${at}, ${at}, ${at},
              ${pgInstant(who.now.epochMicroseconds + WATCHED_US)})
    `;
    await watch(tx, id, asked.zone_ids);
    await jobDue(tx, "price_alert.match", id, newId("job"), who.now);
    return answered(deps, tx, 201, userId, id, who.now);
  });
}

/**
 * Locks the alert for its buyer: the account, the geography when the change names zones (`zoned`), then the alert,
 * then the policy at the clock after them (T1). Another's, or one that isn't there, NOT_FOUND (T7).
 */
async function lockAlert(
  deps: Deps,
  tx: Tx,
  request: FastifyRequest,
  alertId: string,
  zoned = false,
): Promise<
  | {
      readonly userId: string;
      readonly alert: { readonly version: number; readonly pack: string };
      readonly now: ServerNow;
    }
  | Refused
> {
  const mine = async () => {
    const [row] = await tx<{ user_id: string }[]>`SELECT user_id FROM app.price_alert WHERE id = ${alertId}`;
    if (row !== undefined) {
      return allowed(deps, tx, request, { action: "price_alert.own", buyerId: row.user_id }, false);
    }
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    return "refusal" in who ? who : NOT_FOUND;
  };
  const first = await mine();
  if ("refusal" in first) return first;
  await tx`SELECT 1 FROM app.app_user WHERE id = ${first.person.userId} FOR NO KEY UPDATE`;
  if (zoned) await lockGeography(tx, "shared");
  const [alert] = await tx<{ version: number; pack: string }[]>`
    SELECT version, app.variant_now(variant_id) AS pack FROM app.price_alert WHERE id = ${alertId} FOR UPDATE
  `;
  const who = await mine();
  if ("refusal" in who) return who;
  return alert === undefined ? NOT_FOUND : { userId: who.person.userId, alert, now: who.now };
}

/**
 * Changes, pauses or renews an alert (updatePriceAlert; B25), from the version read. Each field says what it says:
 * renewing starts 30 days and watches again, unless `paused` comes with it. Renewing, or watching again, a pack
 * no longer followed is NOT_FOLLOWED. The worker then looks at the prices there already, as at its making.
 */
export async function updatePriceAlert(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { alert_id: alertId } = request.params as { alert_id: string };
  const change = request.body as AlertChange;
  const expected = ifMatch(request.headers["if-match"]);
  return runCommand(deps, reply, undefined, async (tx): Promise<Outcome> => {
    const held = await lockAlert(deps, tx, request, alertId, change.zone_ids !== undefined);
    if ("refusal" in held) return held;
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (held.alert.version !== expected) {
      return { refusal: "VERSION_CONFLICT", facts: { current_version: held.alert.version } };
    }
    const renewed = change.renew === true;
    if ((renewed || change.paused === false) && !(await compared(tx, held.alert.pack))) {
      return { refusal: "NOT_FOLLOWED" };
    }
    if (change.zone_ids !== undefined) {
      const closed = await zonesOpen(tx, change.zone_ids);
      if (closed) return closed;
      await tx`DELETE FROM app.price_alert_zone WHERE alert_id = ${alertId}`;
      await watch(tx, alertId, change.zone_ids);
    }
    const paused = change.paused ?? (renewed ? false : null);
    const at = pgInstant(held.now.epochMicroseconds);
    await tx`
      UPDATE app.price_alert
      SET version = version + 1, updated_at = ${at}, target_xof = COALESCE(${change.target_xof ?? null}, target_xof),
          paused = COALESCE(${paused}, paused)
          ${renewed ? tx`, renewed_at = ${at}, expires_at = ${pgInstant(held.now.epochMicroseconds + WATCHED_US)}` : tx``}
      WHERE id = ${alertId}
    `;
    await jobDue(tx, "price_alert.match", alertId, newId("job"), held.now);
    return answered(deps, tx, 200, held.userId, alertId, held.now);
  });
}

/** Deletes an alert, its zones and what reached it (deletePriceAlert; B25). Sent again, NOT_FOUND (T7). */
export async function deletePriceAlert(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { alert_id: alertId } = request.params as { alert_id: string };
  const refused = await deps.sql.begin(async (tx) => {
    const held = await lockAlert(deps, tx, request, alertId);
    if ("refusal" in held) return held;
    await tx`DELETE FROM app.price_alert WHERE id = ${alertId}`;
    return undefined;
  });
  if (refused) return problem(reply, refused.refusal, refused.facts);
  return reply.code(204).send();
}
