// Studio's checks of the day's prices (the contract's listStudioPriceChecks, getStudioPriceCheck and
// recordStudioPriceCheck; S05; spec §19, §35; FQ118 to FQ121; T1, T2, T6, T7, T9, T24, T46, T54, T55, T72;
// db/migrations/0056; docs/plans/stage-3-price-checks.md): the prices the worker drew for the day
// (./price-check-jobs.ts), one with where to go, and what was found at the counter, as a customer would.
//
// Support and admin read; only an admin records (FQ121). A result is kept on the price that was drawn, whatever the
// shop said since. When it wasn't honoured and still stands, the same command takes it down (FQ120): a new version of
// the price, with the shop's words and the time of its confirmation as they were, which the one rule reads as
// withdrawn (./authz/prices.ts). The shop reads the result as the reason (./branch-prices.ts) and may confirm again at
// once, never the note. Reservations made keep their price (T72), and nothing else follows.
//
// Locks (T24, ADR-071): the check, then the price it's of, as every confirmation takes it. The clock after them (T1).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { quoteExpiresAt } from "@monbro/domain/time";
import { problem } from "./answers.ts";
import { variantCard, versionNumbered, type VersionJson } from "./catalog-entries.ts";
import { audit, idempotencyKey, outbox, requestHash, runCommand, type Outcome, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import { pickupOf } from "./reservations.ts";
import { send } from "./respond.ts";
import { studioActor } from "./studio-verification.ts";
import { operatorOf } from "./support-cases.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Fragment = postgres.PendingQuery<postgres.Row[]>;
type Found = "honoured" | "different_amount" | "unavailable";

const PAGE = 20;
/** The figure's window: the checks recorded in the last 30 days (spec §35). */
const FIGURE_DAYS = 30;

interface CheckRow {
  readonly id: string;
  readonly variant_id: string;
  readonly product: VersionJson;
  readonly branch_id: string;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  readonly address: string;
  readonly landmark: string | null;
  readonly hours: Parameters<typeof pickupOf>[2];
  readonly amount_xof: number;
  readonly confirmed_us: string;
  readonly outcome: Found | null;
  readonly note: string | null;
  readonly withdrew: boolean;
  readonly recorded_by: string | null;
  readonly recorder_name: string | null;
  readonly recorded_us: string | null;
  /** When the shop last confirmed the amount drawn, or null once it said something else of it or it was taken down. */
  readonly standing_us: string | null;
}

const us = (tx: Tx, column: Fragment) => tx`(EXTRACT(EPOCH FROM ${column}) * 1000000)::int8::text`;
const micros = (value: string) => fromMicros(value) ?? 0n;

/** The day's list in its order: by zone, shop and pack, in French order, then id. */
const BY_PLACE = (tx: Tx) => tx`z.name COLLATE app.fr, b.name COLLATE app.fr, k.title COLLATE app.fr, c.id COLLATE "C"`;
/** A check `c`'s facts: what the shop said then (`said`), the pack as it was then (`k`), and its branch as it is now. */
const FACTS = (tx: Tx) => tx`
  app.price_check c
  JOIN app.retail_quote q ON q.id = c.price_id
  JOIN app.retail_quote_version said ON said.quote_id = c.price_id AND said.version = c.price_version
  JOIN app.catalog_version k ON k.entry_id = q.variant_id AND k.number = said.catalog_version
  JOIN app.branch b ON b.id = c.branch_id
  JOIN app.zone z ON z.id = b.zone_id`;

/** Whether the shop's last word on its price is the amount drawn, and no check took it down since. */
const SAID_STILL = (tx: Tx) => tx`(
  q.availability = 'in_stock' AND q.amount_xof = said.amount_xof AND NOT EXISTS (
    SELECT FROM app.price_check w WHERE w.price_id = q.id AND w.withdrawn_version = q.version))`;

/** The checks `rest` selects (a fragment after `WHERE`, on FACTS, with its order and limit). */
const checkRows = (tx: Tx, rest: Fragment) => tx<CheckRow[]>`
  SELECT c.id, q.variant_id, product.version AS product, b.id AS branch_id, b.name AS branch_name, z.id AS zone_id,
         z.name AS zone_name, b.address, b.landmark, b.hours, said.amount_xof::int4 AS amount_xof,
         ${us(tx, tx`said.confirmed_at`)} AS confirmed_us, c.outcome, c.note, c.withdrawn_version IS NOT NULL AS withdrew,
         c.recorded_by, o.display_name AS recorder_name, ${us(tx, tx`c.recorded_at`)} AS recorded_us,
         CASE WHEN ${SAID_STILL(tx)} THEN ${us(tx, tx`q.confirmed_at`)} END AS standing_us
  FROM ${FACTS(tx)}
  LEFT JOIN app.app_user o ON o.id = c.recorded_by
  CROSS JOIN LATERAL (${versionNumbered(tx, tx`q.variant_id`, tx`said.catalog_version`)}) product
  WHERE ${rest}`;

/**
 * Whether the amount drawn still stands at `now` (the contract's `current`): the shop's last word of it, within its 24
 * hours (T2). One confirmed since the clock was read stands too. It isn't whether buyers read it now, which the one rule
 * says (./authz/prices.ts): one they don't, for want of a free unit or because the product is marked out of stock, the
 * pack stopped or the shop's prices hidden, would come back as it was once that ends, so it's still one to take down.
 */
const stands = (row: Pick<CheckRow, "standing_us">, now: ServerNow) =>
  row.standing_us !== null && now.epochMicroseconds < quoteExpiresAt(micros(row.standing_us));

/** The contract's price drawn, in the day's list or alone. */
const drawnOf = (row: CheckRow, deps: Pick<Deps, "storage">) => ({
  id: row.id,
  variant: variantCard(row.variant_id, row.product, deps.storage),
  shop: { branch_id: row.branch_id, name: row.branch_name, zone: { id: row.zone_id, name: row.zone_name } },
  amount_xof: row.amount_xof,
  confirmed_at: contractInstant(micros(row.confirmed_us)),
  expires_at: contractInstant(quoteExpiresAt(micros(row.confirmed_us))),
});

const summaryOf = (row: CheckRow, deps: Pick<Deps, "storage">) => ({
  ...drawnOf(row, deps),
  ...(row.outcome === null || row.recorded_us === null
    ? {}
    : { outcome: row.outcome, recorded_at: contractInstant(micros(row.recorded_us)) }),
});

/** The contract's StudioPriceCheck at `now`. */
const checkOf = (row: CheckRow, deps: Pick<Deps, "storage">, now: ServerNow) => ({
  ...drawnOf(row, deps),
  place: pickupOf(row.address, row.landmark, row.hours),
  current: stands(row, now),
  ...(row.outcome === null || row.recorded_by === null || row.recorded_us === null
    ? {}
    : {
        result: {
          outcome: row.outcome,
          ...(row.note === null ? {} : { note: row.note }),
          price_withdrawn: row.withdrew,
          by: operatorOf(row.recorded_by, row.recorder_name),
          recorded_at: contractInstant(micros(row.recorded_us)),
        },
      }),
  server_time: contractInstant(now.epochMicroseconds),
});

async function checkRow(tx: Tx, checkId: string): Promise<CheckRow | undefined> {
  const [row] = await checkRows(tx, tx`c.id = ${checkId}`);
  return row;
}

/**
 * S05 / Prix du Jour (listStudioPriceChecks), for support and admin: the prices drawn that nobody has checked, until
 * their 24 hours end, or a day after the draw while the shop has confirmed the same amount again since, by zone, shop
 * and pack; or those checked, the last first; then id. With the last 30 days'
 * figure, of every zone (spec §35). A cursor is the last check shown, read at its place.
 */
export async function listStudioPriceChecks(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const {
    state = "to_check",
    cursor,
    limit = PAGE,
  } = request.query as {
    state?: "to_check" | "checked";
    cursor?: string;
    limit?: number;
  };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioPriceChecks", now);
    if ("refusal" in operator) return operator;
    const at = tx`${pgInstant(now.epochMicroseconds)}::timestamptz`;
    const done = state === "checked";
    const order = done ? tx`c.recorded_at DESC, c.id COLLATE "C"` : BY_PLACE(tx);
    let after = tx`true`;
    if (cursor !== undefined) {
      const [from] = await tx<{ zone: string; shop: string; title: string; recorded_us: string | null }[]>`
        SELECT z.name AS zone, b.name AS shop, k.title, ${us(tx, tx`c.recorded_at`)} AS recorded_us
        FROM ${FACTS(tx)} WHERE c.id = ${cursor}
      `;
      if (from === undefined || (done && from.recorded_us === null)) return { invalid: "cursor" };
      const seen = tx`${pgInstant(micros(from.recorded_us ?? "0"))}::timestamptz`;
      after = done
        ? tx`(c.recorded_at < ${seen} OR (c.recorded_at = ${seen} AND c.id COLLATE "C" > ${cursor}::text COLLATE "C"))`
        : tx`(${order}) > (${from.zone}::text COLLATE app.fr, ${from.shop}::text COLLATE app.fr,
                           ${from.title}::text COLLATE app.fr, ${cursor}::text COLLATE "C")`;
    }
    const which = done
      ? tx`c.recorded_at IS NOT NULL`
      : tx`c.recorded_at IS NULL AND c.drawn_at > ${at} - interval '24 hours'
           AND (said.confirmed_at > ${at} - interval '24 hours'
                OR (q.confirmed_at > ${at} - interval '24 hours' AND ${SAID_STILL(tx)}))`;
    const rows = await checkRows(tx, tx`${which} AND ${after} ORDER BY ${order} LIMIT ${limit + 1}`);
    const items = rows.slice(0, limit);
    const last = rows.length > limit ? items.at(-1) : undefined;
    const [figure] = await tx<{ honoured: number; different_amount: number; unavailable: number }[]>`
      SELECT pg_catalog.count(*) FILTER (WHERE outcome = 'honoured')::int4 AS honoured,
             pg_catalog.count(*) FILTER (WHERE outcome = 'different_amount')::int4 AS different_amount,
             pg_catalog.count(*) FILTER (WHERE outcome = 'unavailable')::int4 AS unavailable
      FROM app.price_check
      WHERE recorded_at > ${at} - make_interval(days => ${FIGURE_DAYS})
    `;
    if (figure === undefined) throw new Error("price-checks: the figure is missing");
    return {
      page: {
        items: items.map((row) => summaryOf(row, deps)),
        ...figure,
        ...(last === undefined ? {} : { next_cursor: last.id }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioPriceCheckPage", answer.page);
}

/** S05 / Contrôle de prix (getStudioPriceCheck), for support and admin; a guessed one NOT_FOUND (T7). */
export async function getStudioPriceCheck(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { check_id: checkId } = request.params as { check_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "getStudioPriceCheck", now);
    if ("refusal" in operator) return operator;
    const row = await checkRow(tx, checkId);
    return row === undefined ? { refusal: "NOT_FOUND" as const } : { value: checkOf(row, deps, now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioPriceCheck", answer.value);
}

/**
 * Takes the price down, under its lock: its next version, the shop's words and the time of its confirmation as they
 * were (T2), and the event that tells the shop (T46, T55). Its number, which the check keeps.
 */
async function takeDown(
  tx: Tx,
  priceId: string,
  by: { readonly personId: string; readonly requestId: string; readonly now: ServerNow },
): Promise<number> {
  const [price] = await tx<{ version: number; branch_id: string; variant_id: string }[]>`
    UPDATE app.retail_quote SET version = version + 1 WHERE id = ${priceId} RETURNING version, branch_id, variant_id
  `;
  if (price === undefined) throw new Error("price-checks: a price went missing under its lock");
  await tx`
    INSERT INTO app.retail_quote_version (quote_id, version, availability, amount_xof, amount_version, catalog_version,
                                          confirmed_at, person_id, request_id)
    SELECT id, version, availability, amount_xof, amount_version, catalog_version, confirmed_at, ${by.personId},
           ${by.requestId}
    FROM app.retail_quote WHERE id = ${priceId}
  `;
  await outbox(tx, {
    type: "price.withdrawn",
    aggregateType: "retail_quote",
    aggregateId: priceId,
    aggregateVersion: price.version,
    requestId: by.requestId,
    now: by.now,
    payload: { quote_id: priceId, branch_id: price.branch_id, variant_id: price.variant_id },
  });
  return price.version;
}

/**
 * Records what a check found (recordStudioPriceCheck), an admin's, as one command (T54): the receipt; the policy before
 * anything is looked up; the check `FOR UPDATE` (NOT_FOUND if there's none), then its price; the clock and the policy
 * after them (T1); one checked already STATE_CONFLICT. A price not honoured that still stands is taken down, then the
 * check takes its result, with who and in which request, and Studio's trail its row.
 */
export async function recordStudioPriceCheck(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { check_id: checkId } = request.params as { check_id: string };
  const { outcome, note } = request.body as { outcome: Found; note?: string };
  const operationId = "recordStudioPriceCheck";
  /** The policy, then the check (T7): what a retry asks first, and what a request without a key learns. */
  const mayReplay = async (tx: Tx): Promise<Refusing> => {
    const operator = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const [found] = await tx`SELECT 1 FROM app.price_check WHERE id = ${checkId}`;
    return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(mayReplay);
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "studio" ? actor.userId : "",
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay,
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const [check] = await tx<{ price_id: string; done: boolean }[]>`
      SELECT price_id, recorded_at IS NOT NULL AS done FROM app.price_check WHERE id = ${checkId} FOR UPDATE
    `;
    if (check === undefined) return { refusal: "NOT_FOUND" };
    await tx`SELECT 1 FROM app.retail_quote WHERE id = ${check.price_id} FOR UPDATE`;
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    if (check.done) return { refusal: "STATE_CONFLICT" };
    const before = await checkRow(tx, checkId);
    if (before === undefined) throw new Error("price-checks: a check went missing under its lock");
    const by = { personId: operator.userId, requestId: request.id, now };
    const withdrawn = outcome !== "honoured" && stands(before, now) ? await takeDown(tx, check.price_id, by) : null;
    await tx`
      UPDATE app.price_check
      SET outcome = ${outcome}, note = ${note ?? null}, withdrawn_version = ${withdrawn},
          recorded_by = ${by.personId}, request_id = ${by.requestId}, recorded_at = ${pgInstant(now.epochMicroseconds)}
      WHERE id = ${checkId}
    `;
    await audit(tx, {
      actorId: by.personId,
      action: "price_check.record",
      targetType: "price_check",
      targetId: checkId,
      reason: note ?? null,
      requestId: by.requestId,
      now,
    });
    const row = await checkRow(tx, checkId);
    if (row === undefined) throw new Error("price-checks: a check went missing in its own transaction");
    return {
      ok: { status: 201, audience: "studio", schema: "StudioPriceCheck", value: checkOf(row, deps, now), now },
    };
  });
}
