// The prices shops lowered, and Studio's look at those cut by more than half (the contract's listStudioPriceDrops and
// showStudioPriceDrop; ADR-099, FQ163; T1, T2, T6, T7, T9, T24, T28, T54; db/migrations/0114;
// docs/plans/stage-6-boutiques.md section "The rules of the price drops Studio looks at").
//
// Nobody writes a drop: `priceDrops` works them out from the prices' own histories, for the news of the shops a buyer
// follows (./shop-news.ts) and for Studio alike, so the two can't disagree. One cut by more than half is most often a zero
// forgotten: the shop's followers aren't told of it until an administrator shows it. What they show is that amount, whatever the shop
// confirms of it again; its next one is another. Support reads them. Nothing else follows: the price itself is the
// shop's, and stands in Le Prix du Jour whether or not its drop is shown. One leaves the list by itself, when its price
// ends or changes, or no longer reaches buyers.
//
// Locks (T24): the price, then what was shown of it. The clock after it (T1).
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { pricesCounted } from "./authz/prices.ts";
import { variantCard, versionOf, type VersionJson } from "./catalog-entries.ts";
import { audit, idempotencyKey, ifMatch, requestHash, runCommand, type Outcome, type Refusing } from "./command.ts";
import { micros, shopPrice } from "./daily-prices.ts";
import type { Deps } from "./deps.ts";
import { send } from "./respond.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Fragment = postgres.PendingQuery<postgres.Row[]>;

const PAGE = 20;
/** How long a shop's news is one, a price lowered among them (FQ163). */
export const NEWS_DAYS = 14;
/** How long a price counted to be one lowered from, and how far back (FQ163). */
const COUNTED_HOURS = 6;
const PRICE_DAYS = 30;

/** A cursor as listStudioPriceDrops writes it: when the last one shown was lowered, in microseconds, and its id. */
const CURSOR = /^([0-9]{1,17}):([a-z]{3}_[A-Za-z0-9_-]{1,60})$/u;

/**
 * The prices lowered between `since` and `now` among those `which` selects (a condition on the price `q`), as SQL to read
 * from: `price_id`, `amount_version`, `branch_id`, `variant_id`, `amount_xof`, `at`, `before_xof` and `held` (T2, T28,
 * FQ163). A price is lowered when it's under the one just before it, and under the lowest amount at which, or under which,
 * the shop's price of that pack counted for six hours in the thirty days before: that's the one it's lowered from. Nothing
 * is said when the price didn't count six hours at that amount, or above it, either: so a price confirmed again says
 * nothing, nor does one raised to be cut, nor one after an amount typed wrong for a while. Nor is anything said when a
 * check of Studio's found another amount than that one at the counter. One cut by more than half is `held` until Studio
 * shows it: no follower reads it meanwhile. Whether the price still counts is the reader's to ask.
 */
export const priceDrops = (tx: Tx, which: Fragment, since: string, now: string) => tx`(
  SELECT q.id AS price_id, q.amount_version, q.branch_id, q.variant_id, q.amount_xof, changed.confirmed_at AS at,
         lowest.amount_xof AS before_xof,
         q.amount_xof * 2 < lowest.amount_xof AND NOT EXISTS (
           SELECT FROM app.price_drop_shown s WHERE s.price_id = q.id AND s.amount_version = q.amount_version) AS held
  FROM app.retail_quote q
  JOIN app.retail_quote_version changed ON changed.quote_id = q.id AND changed.version = q.amount_version
  JOIN app.retail_quote_version previous ON previous.quote_id = q.id AND previous.version = q.amount_version - 1
  CROSS JOIN LATERAL (SELECT changed.confirmed_at - make_interval(days => ${PRICE_DAYS}) AS from_then) looked
  CROSS JOIN LATERAL (
    SELECT a.amount_xof, a.at_least
    FROM (
      SELECT s.amount_xof, sum(s.hours) OVER (ORDER BY s.amount_xof) AS at_most,
             sum(s.hours) OVER (ORDER BY s.amount_xof DESC) AS at_least
      FROM (
        SELECT v.amount_xof, sum(v.until - greatest(v.confirmed_at, looked.from_then)) AS hours
        FROM (
          SELECT w.version, w.availability, w.amount_xof, w.confirmed_at,
                 least(w.confirmed_at + interval '24 hours', lead(w.confirmed_at) OVER (ORDER BY w.version), down.recorded_at)
                   AS until
          FROM app.retail_quote_version w
          LEFT JOIN app.price_check down ON down.price_id = w.quote_id AND down.withdrawn_version = w.version
          WHERE w.quote_id = q.id AND w.version <= q.amount_version AND w.confirmed_at > looked.from_then - interval '24 hours'
        ) v
        WHERE v.version < q.amount_version AND v.availability = 'in_stock' AND v.until > looked.from_then
        GROUP BY v.amount_xof
      ) s
    ) a
    WHERE a.at_most >= make_interval(hours => ${COUNTED_HOURS})
    ORDER BY a.amount_xof LIMIT 1
  ) lowest
  WHERE ${which} AND q.amount_version > 1
    AND changed.confirmed_at > ${since} AND changed.confirmed_at <= ${now}
    AND lowest.at_least >= make_interval(hours => ${COUNTED_HOURS})
    AND q.amount_xof < previous.amount_xof AND q.amount_xof < lowest.amount_xof
    AND NOT EXISTS (SELECT FROM app.price_check c
                    JOIN app.retail_quote_version w ON w.quote_id = c.price_id AND w.version = c.price_version
                    WHERE c.price_id = q.id AND c.outcome = 'different_amount' AND w.amount_xof = lowest.amount_xof
                      AND w.confirmed_at > looked.from_then - interval '24 hours'))`;

interface HeldRow {
  readonly id: string;
  readonly amount_version: number;
  readonly variant_id: string;
  readonly published: VersionJson | null;
  readonly branch_id: string;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  readonly before_xof: number;
  readonly amount_xof: number;
  readonly at_us: string;
  readonly confirmed_us: string;
}

/**
 * The drops Studio has to look at, as a query's first parts: `held`, those cut by more than half that nobody has shown
 * yet, and `price`, which of their prices buyers read at `now` (./authz/prices.ts). Of every shop; or of `priceId` alone.
 */
const toLookAt = (tx: Tx, now: ServerNow, priceId?: string) => {
  const until = pgInstant(now.epochMicroseconds);
  const since = pgInstant(now.epochMicroseconds - BigInt(NEWS_DAYS) * 86_400_000_000n);
  // Asked first of each price, before its history is added up: whether it stands, and was ever more than twice as much.
  const which =
    priceId === undefined
      ? tx`q.confirmed_at > ${until}::timestamptz - interval '24 hours' AND EXISTS (
             SELECT FROM app.retail_quote_version dearer
             WHERE dearer.quote_id = q.id AND dearer.version < q.amount_version AND dearer.amount_xof > q.amount_xof * 2)`
      : tx`q.id = ${priceId}`;
  const lines = {
    branches: tx`ARRAY(SELECT h.branch_id FROM held h)`,
    variants: tx`ARRAY(SELECT h.variant_id FROM held h)`,
  };
  return tx`
    held AS MATERIALIZED (SELECT d.* FROM ${priceDrops(tx, which, since, until)} d WHERE d.held),
    price AS MATERIALIZED (SELECT * FROM ${pricesCounted(tx, lines, now)})`;
};

/** The drops to look at that `rest` selects (a fragment after `WHERE`, with its order and limit). */
const heldRows = (tx: Tx, now: ServerNow, rest: Fragment, priceId?: string) => tx<HeldRow[]>`
  WITH ${toLookAt(tx, now, priceId)}
  SELECT h.price_id AS id, h.amount_version, h.variant_id, published.version AS published, b.id AS branch_id,
         b.name AS branch_name, z.id AS zone_id, z.name AS zone_name, h.before_xof::int4 AS before_xof,
         h.amount_xof::int4 AS amount_xof, ${micros(tx, tx`h.at`)} AS at_us, ${micros(tx, tx`price.confirmed_at`)} AS confirmed_us
  FROM held h JOIN price ON price.id = h.price_id
  JOIN app.branch b ON b.id = h.branch_id JOIN app.zone z ON z.id = b.zone_id
  LEFT JOIN LATERAL (${versionOf(tx, tx`h.variant_id`, "published")}) published ON true
  WHERE ${rest}`;

/** How many drops wait for Studio at `now`, for its overview. */
export async function priceDropsToLookAt(tx: Tx, now: ServerNow): Promise<number> {
  const [row] = await tx<{ n: number }[]>`
    WITH ${toLookAt(tx, now)} SELECT pg_catalog.count(*)::int4 AS n FROM held h JOIN price ON price.id = h.price_id`;
  return row?.n ?? 0;
}

/** One drop as Studio reads it (the contract's StudioPriceDrop). */
function dropOf(row: HeldRow, deps: Pick<Deps, "storage">): Record<string, unknown> {
  const at = fromMicros(row.at_us);
  if (at === null || row.published === null) throw new Error("price-drops: one without its time or its product");
  const price = shopPrice(row);
  return {
    id: row.id,
    version: row.amount_version,
    variant: variantCard(row.variant_id, row.published, deps.storage),
    shop: { branch_id: row.branch_id, name: row.branch_name, zone: { id: row.zone_id, name: row.zone_name } },
    before_xof: row.before_xof,
    amount_xof: row.amount_xof,
    lowered_at: contractInstant(at),
    expires_at: price["expires_at"],
  };
}

/**
 * S05 / Baisses de prix (listStudioPriceDrops), for support and admin: the drops nobody has shown yet, while their price
 * counts, the last lowered first, then id. A cursor that isn't one is INVALID_REQUEST.
 */
export async function listStudioPriceDrops(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { cursor?: string; limit?: number };
  const limit = query.limit ?? PAGE;
  const cursor = query.cursor === undefined ? undefined : CURSOR.exec(query.cursor);
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioPriceDrops", now);
    if ("refusal" in operator) return operator;
    if (cursor === null) return { refusal: "INVALID_REQUEST" as const, facts: { param: "cursor" } };
    const seen = cursor === undefined ? undefined : { at: pgInstant(BigInt(cursor[1] ?? 0)), id: cursor[2] ?? "" };
    const after =
      seen === undefined
        ? tx`true`
        : tx`(h.at < ${seen.at} OR (h.at = ${seen.at} AND h.price_id COLLATE "C" > ${seen.id}))`;
    const rows = await heldRows(tx, now, tx`${after} ORDER BY h.at DESC, h.price_id COLLATE "C" LIMIT ${limit + 1}`);
    const page = rows.slice(0, limit);
    const last = rows.length > limit ? page.at(-1) : undefined;
    return {
      page: {
        items: page.map((row) => dropOf(row, deps)),
        ...(last === undefined ? {} : { next_cursor: `${last.at_us}:${last.id}` }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, "facts" in answer ? answer.facts : undefined);
  return send(reply, 200, "studio", "StudioPriceDropPage", answer.page);
}

/**
 * Shows a drop to the shop's followers (showStudioPriceDrop), an admin's, as one command (T54): the receipt; the price
 * `FOR UPDATE` (NOT_FOUND if there's none); the clock and the policy after it (T1); `If-Match`, the version its amount
 * last changed at (missing INVALID_REQUEST, another amount since VERSION_CONFLICT); one that isn't to look at any more,
 * shown already or its price ended, STATE_CONFLICT. Then it's kept, with who and in which request, and Studio's trail its
 * row. From then on the news say it, dated from when the shop lowered it (./shop-news.ts).
 */
export async function showStudioPriceDrop(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { price_id: priceId } = request.params as { price_id: string };
  const operationId = "showStudioPriceDrop";
  /** The policy, then the price (T7): what a retry asks first, and what a request without a key learns. */
  const mayReplay = async (tx: Tx): Promise<Refusing> => {
    const operator = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const [found] = await tx`SELECT 1 FROM app.retail_quote WHERE id = ${priceId}`;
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
    // The version named is all that's asked: the same key for another amount is another request (T54).
    hash: requestHash(request.method, request.url, { version: request.headers["if-match"] }),
    mayReplay,
  };
  const expected = ifMatch(request.headers["if-match"]);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const [price] = await tx<{ amount_version: number }[]>`
      SELECT amount_version FROM app.retail_quote WHERE id = ${priceId} FOR UPDATE`;
    if (price === undefined) return { refusal: "NOT_FOUND" };
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (price.amount_version !== expected)
      return { refusal: "VERSION_CONFLICT", facts: { current_version: price.amount_version } };
    const [drop] = await heldRows(tx, now, tx`true`, priceId);
    if (drop === undefined) return { refusal: "STATE_CONFLICT" };
    await tx`
      INSERT INTO app.price_drop_shown (price_id, amount_version, shown_by, request_id, shown_at)
      VALUES (${priceId}, ${price.amount_version}, ${operator.userId}, ${request.id}, ${pgInstant(now.epochMicroseconds)})`;
    await audit(tx, {
      actorId: operator.userId,
      action: "price_drop.show",
      targetType: "price_drop",
      targetId: priceId,
      reason: null,
      requestId: request.id,
      now,
    });
    return { ok: { status: 201, audience: "studio", schema: "StudioPriceDrop", value: dropOf(drop, deps), now } };
  });
}
