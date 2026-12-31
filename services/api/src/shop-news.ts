// Actualités: what the shops a buyer follows did lately (the contract's listMyShopNews; ADR-099, FQ163; T1, T2, T6, T7, T9,
// T10, T16, T28, T46, T62, T66, T68; docs/plans/stage-6-boutiques.md section "The rules of the news").
//
// Nobody writes a news, the server no more than a shop: the page is worked out as it's read, from the histories already
// kept, so it can't disagree with what the shop's own page says. Four kinds, over fourteen days:
// - a price lowered, under what it was and what it counted at in the thirty days before the change (`priceDrops`);
// - a product the branch never had before (`firsts`);
// - a product back after six hours or more without it, that the shop has now (`comebacks`);
// - a Plan d'offre published, as it stands now, ended or cancelled included (0080).
// One line for a product, its latest news; three of a kind for a shop and a day, the last with how many more. Each says what
// its product or its plan is now, by the rules of the pages it opens (./authz/prices.ts, ./campaign-view.ts), so a price
// that ended is never shown (T2).
//
// It's the signed-in buyer's alone, from the shops they keep (./favourites.ts) whose page guests can open and that take
// buyers. No shop learns who follows it, and no model takes part (T68).
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { atOneTime, packCompared, packsThere, pricesAhead, pricesCounted, type Lines } from "./authz/prices.ts";
import { campaignCardOf, campaignRows, type CampaignRow } from "./campaign-view.ts";
import { variantCard, versionOf, type VersionJson } from "./catalog-entries.ts";
import { countedUntil, micros, shopPrice } from "./daily-prices.ts";
import type { Deps } from "./deps.ts";
import { allowed } from "./pro.ts";
import { send } from "./respond.ts";
import { branchLines, type BranchLine } from "./storefront-facts.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Fragment = postgres.PendingQuery<postgres.Row[]>;

const PAGE = 20;
/** How long a news is one, and how many of a kind a shop shows for one day (FQ163). */
const DAYS = 14;
const A_DAY = 3;
/** How long a product was out to be back, how long a price counted to be one lowered from, and how far back (FQ163). */
const OUT_HOURS = 6;
const COUNTED_HOURS = 6;
const PRICE_DAYS = 30;

/** A cursor as listMyShopNews writes it: when the last one shown happened, in microseconds, and its id. */
const CURSOR = /^([0-9]{1,17}):(snw_[0-9a-f]{32})$/u;

interface NewsRow {
  readonly ahead: boolean;
  readonly type: "price_drop" | "new_product" | "back_in_stock" | "new_plan" | null;
  readonly id: string;
  readonly at_us: string;
  readonly more: number;
  readonly branch_id: string;
  readonly variant_id: string | null;
  readonly campaign_id: string | null;
  readonly published: VersionJson | null;
  readonly before_xof: number | null;
  readonly there: boolean;
  readonly price_id: string | null;
  readonly amount_xof: number;
  readonly confirmed_us: string;
}
type News = NewsRow & { readonly type: NonNullable<NewsRow["type"]> };

/**
 * The prices these branches lowered between `since` and `now`, as SQL to read from: `price_id`, `branch_id`, `variant_id`,
 * `at` and `before_xof` (T2, T28, FQ163). A price is lowered when it's under the one just before it, and under the lowest
 * amount at which, or under which, the shop's price of that pack counted for six hours in the thirty days before: that's
 * the one it's lowered from. Nothing is said when the price didn't count six hours at that amount, or above it, either: so
 * a price confirmed again says nothing, nor does one raised to be cut, nor one after an amount typed wrong for a while. Nor
 * is anything said when a check of Studio's found another amount than that one at the counter. A price cut by more than
 * half isn't among them: most often a zero forgotten, it waits for Studio. Whether the price still counts is the reader's
 * to ask.
 */
const priceDrops = (tx: Tx, branches: Fragment, since: string, now: string) => tx`(
  SELECT q.id AS price_id, q.branch_id, q.variant_id, changed.confirmed_at AS at, lowest.amount_xof AS before_xof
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
  WHERE q.branch_id = ANY(${branches}) AND q.amount_version > 1
    AND changed.confirmed_at > ${since} AND changed.confirmed_at <= ${now}
    AND lowest.at_least >= make_interval(hours => ${COUNTED_HOURS})
    AND q.amount_xof < previous.amount_xof AND q.amount_xof < lowest.amount_xof AND q.amount_xof * 2 >= lowest.amount_xof
    AND NOT EXISTS (SELECT FROM app.price_check c
                    JOIN app.retail_quote_version w ON w.quote_id = c.price_id AND w.version = c.price_version
                    WHERE c.price_id = q.id AND c.outcome = 'different_amount' AND w.amount_xof = lowest.amount_xof
                      AND w.confirmed_at > looked.from_then - interval '24 hours'))`;

/**
 * The products these branches never had before, as SQL to read from: `branch_id`, `variant_id` and `at`, when the shop first
 * had it: the first word of its list, of its price or of its units that says so, under any product merged into this one too.
 * One only listed, « à confirmer », isn't one yet; one taken off and listed again keeps its first time; and a price says
 * nothing of one the list said out before it was ever there.
 */
const firsts = (tx: Tx, branches: Fragment, since: string, now: string) => tx`(
  SELECT r.branch_id, r.variant_id, had.at
  FROM (
    SELECT p.branch_id, p.variant_id, p.state,
           p.availability = 'unavailable' AND p.available_at IS NULL AND p.out_since IS NULL AS never,
           min(p.available_at) OVER (PARTITION BY p.branch_id, CASE WHEN v.merged_into IS NULL THEN p.variant_id
                                                                    ELSE app.variant_now(p.variant_id) END) AS available_at
    FROM app.branch_product p JOIN app.variant v ON v.id = p.variant_id
    WHERE p.branch_id = ANY(${branches}) AND p.condition = 'new'
  ) r
  CROSS JOIN LATERAL (
    WITH RECURSIVE same (id) AS (
      SELECT r.variant_id::text UNION SELECT v.id::text FROM same JOIN app.variant v ON v.merged_into = same.id
    )
    SELECT least(r.available_at, min(least(
      (SELECT o.confirmed_at FROM app.retail_quote q JOIN app.retail_quote_version o ON o.quote_id = q.id AND o.version = 1
       WHERE NOT r.never AND q.branch_id = r.branch_id AND q.variant_id = same.id),
      (SELECT m.recorded_at FROM app.stock_move m
       WHERE m.branch_id = r.branch_id AND m.variant_id = same.id AND m.condition = 'new' AND m.free_after > 0
       ORDER BY m.version_after LIMIT 1)))) AS at
    FROM same
  ) had
  WHERE r.state = 'active' AND (r.available_at IS NULL OR r.available_at > ${since})
    AND had.at > ${since} AND had.at <= ${now})`;

/**
 * When products these branches had been without for six hours came back, between `since` and `now`, as SQL to read from:
 * `branch_id`, `variant_id`, `at`, one row per word of it. Said in the shop's list (0111); by a price confirmed after
 * « Indisponible »; or by units received or counted on a line that had none free. Whether the shop has it now, by all three
 * together, is the reader's to ask.
 */
const comebacks = (tx: Tx, branches: Fragment, since: string, now: string) => tx`(
  SELECT r.branch_id, r.variant_id, r.back_at AS at
  FROM app.branch_product r
  WHERE r.branch_id = ANY(${branches}) AND r.condition = 'new' AND r.state = 'active' AND r.back_at > ${since} AND r.back_at <= ${now}
  UNION ALL
  SELECT q.branch_id, q.variant_id, again.confirmed_at
  FROM app.retail_quote q
  JOIN app.retail_quote_version out ON out.quote_id = q.id AND out.availability = 'unavailable'
  JOIN app.retail_quote_version again ON again.quote_id = q.id AND again.version = out.version + 1
                                     AND again.availability = 'in_stock'
                                     AND again.confirmed_at > ${since} AND again.confirmed_at <= ${now}
  CROSS JOIN LATERAL (SELECT o.version FROM app.retail_quote_version o
                      WHERE o.quote_id = q.id AND o.version < out.version AND o.availability = 'in_stock'
                      ORDER BY o.version DESC LIMIT 1) had
  JOIN app.retail_quote_version gone ON gone.quote_id = q.id AND gone.version = had.version + 1
  WHERE q.branch_id = ANY(${branches}) AND q.confirmed_at > ${since}
    AND gone.confirmed_at <= again.confirmed_at - make_interval(hours => ${OUT_HOURS})
  UNION ALL
  SELECT m.branch_id, m.variant_id, m.recorded_at
  FROM app.stock_move m
  CROSS JOIN LATERAL (SELECT o.recorded_at FROM app.stock_move o
                      WHERE o.branch_id = m.branch_id AND o.variant_id = m.variant_id AND o.condition = m.condition
                        AND o.version_after < m.version_after AND o.free_delta <> 0
                      ORDER BY o.version_after DESC LIMIT 1) emptied
  WHERE m.branch_id = ANY(${branches}) AND m.condition = 'new' AND m.reason IN ('received', 'count')
    AND m.recorded_at > ${since} AND m.recorded_at <= ${now} AND m.free_delta > 0 AND m.free_after = m.free_delta
    AND emptied.recorded_at <= m.recorded_at - make_interval(hours => ${OUT_HOURS}))`;

/**
 * A page of the news of these branches at `now`: the latest first, then id. A price lowered is one while that price
 * counts; a product back, while the shop has it, as its own page says (`packsThere`); a new one that ran out since stays,
 * said so, while Le Prix du Jour compares it. A shop's product has one line, its latest news: a price lowered as it came
 * back is a price lowered.
 */
const newsAt = (
  tx: Tx,
  branches: Fragment,
  now: ServerNow,
  after: { readonly at: string; readonly id: string } | undefined,
  take: number,
) => {
  const until = pgInstant(now.epochMicroseconds);
  const since = pgInstant(now.epochMicroseconds - BigInt(DAYS) * 86_400_000_000n);
  const told: Lines = { branches, variants: tx`ARRAY(SELECT t.variant_id FROM told t WHERE t.variant_id IS NOT NULL)` };
  return tx<NewsRow[]>`
    WITH told AS MATERIALIZED (
      SELECT 'price_drop' AS type, d.price_id::text AS source, d.at, d.branch_id, d.variant_id::text AS variant_id,
             NULL::text AS campaign_id, d.before_xof
      FROM ${priceDrops(tx, branches, since, until)} d
      UNION ALL
      SELECT 'new_product', f.branch_id || ':' || f.variant_id, f.at, f.branch_id, f.variant_id, NULL, NULL
      FROM ${firsts(tx, branches, since, until)} f
      UNION ALL
      SELECT 'back_in_stock', b.branch_id || ':' || b.variant_id, max(b.at), b.branch_id, b.variant_id, NULL, NULL
      FROM ${comebacks(tx, branches, since, until)} b
      GROUP BY b.branch_id, b.variant_id
      UNION ALL
      SELECT 'new_plan', c.id, c.published_at, c.branch_id, NULL, c.id, NULL
      FROM app.campaign c
      WHERE c.branch_id = ANY(${branches}) AND c.published_at > ${since} AND c.published_at <= ${until}
    ),
    price AS MATERIALIZED (SELECT * FROM ${pricesCounted(tx, told, now)}),
    news AS MATERIALIZED (
      SELECT DISTINCT ON (t.branch_id, COALESCE(t.variant_id, t.campaign_id))
             t.*, there.variant_id IS NOT NULL AS there, q.id AS price_id, q.amount_xof, q.confirmed_at,
             'snw_' || pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
               t.type || ':' || t.source || ':' || ${micros(tx, tx`t.at`)}, 'UTF8')), 'hex'), 32) AS id
      FROM told t
      LEFT JOIN ${packsThere(tx, told, now)} there ON there.branch_id = t.branch_id AND there.variant_id = t.variant_id
      LEFT JOIN price q ON q.branch_id = t.branch_id AND q.variant_id = t.variant_id
      WHERE CASE t.type
              WHEN 'new_plan' THEN true
              WHEN 'price_drop' THEN q.id IS NOT NULL
              WHEN 'back_in_stock' THEN there.variant_id IS NOT NULL
              ELSE there.variant_id IS NOT NULL OR ${packCompared(tx, tx`t.variant_id`)}
            END
      ORDER BY t.branch_id, COALESCE(t.variant_id, t.campaign_id), t.at DESC,
               array_position(ARRAY['price_drop', 'back_in_stock', 'new_product'], t.type)
    ),
    counted AS (
      SELECT n.*, row_number() OVER (this_day ORDER BY n.at DESC, n.id COLLATE "C") AS nth, count(*) OVER this_day AS alike
      FROM news n
      WINDOW this_day AS (PARTITION BY n.branch_id, n.type, (n.at AT TIME ZONE 'Africa/Ouagadougou')::date)
    )
    SELECT ${pricesAhead(tx, { branches, variants: null }, now)} AS ahead, p.type, p.id, ${micros(tx, tx`p.at`)} AS at_us,
           CASE WHEN p.nth = ${A_DAY} THEN p.alike - p.nth ELSE 0 END::int4 AS more, p.branch_id, p.variant_id, p.campaign_id,
           published.version AS published, p.before_xof::int4 AS before_xof, p.there, p.price_id,
           p.amount_xof::int4 AS amount_xof, ${micros(tx, tx`p.confirmed_at`)} AS confirmed_us
    FROM (SELECT 1) one
    LEFT JOIN LATERAL (
      SELECT * FROM counted c
      WHERE c.nth <= ${A_DAY}
        ${after === undefined ? tx`` : tx`AND (c.at < ${after.at} OR (c.at = ${after.at} AND c.id COLLATE "C" > ${after.id}))`}
      ORDER BY c.at DESC, c.id COLLATE "C"
      LIMIT ${take}
    ) p ON true
    LEFT JOIN LATERAL (${versionOf(tx, tx`p.variant_id`, "published")}) published ON true
    ORDER BY p.at DESC, p.id COLLATE "C"
  `;
};

/**
 * What the shops the signed-in buyer follows did (listMyShopNews), a page at a time; nothing when they follow none. Its
 * prices and its plans are as they stand at `server_time`: read once more when one changed while it was read (T1, T2). A
 * cursor that isn't one is INVALID_REQUEST.
 */
export async function listMyShopNews(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const query = request.query as { cursor?: string; limit?: number };
  const limit = query.limit ?? PAGE;
  const cursor = query.cursor === undefined ? undefined : CURSOR.exec(query.cursor);
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    if (cursor === null) return { refusal: "INVALID_REQUEST" as const, facts: { param: "cursor" } };
    const after = cursor === undefined ? undefined : { at: pgInstant(BigInt(cursor[1] ?? 0)), id: cursor[2] ?? "" };
    const kept = tx`b.id IN (SELECT f.branch_id FROM app.favourite f WHERE f.user_id = ${who.person.userId})`;
    const shops = new Map(
      (await branchLines(tx, kept)).filter((line) => line.published && line.open).map((line) => [line.id, line]),
    );
    const { answer: read, now } = await atOneTime(deps.clock, tx, who.now, async (at) => {
      const rows = (await newsAt(tx, tx`${[...shops.keys()]}::text[]`, at, after, limit + 1)) as readonly NewsRow[];
      const news = rows.filter((row): row is News => row.type !== null);
      const plans = news.flatMap((row) => row.campaign_id ?? []);
      const cards = plans.length === 0 ? [] : await campaignRows(tx, tx`c.id = ANY(${plans}::text[])`, at);
      return { news, plans: cards, ahead: rows[0]?.ahead === true || cards.some((row) => row.ahead) };
    });
    const plans = new Map(read.plans.map((row) => [row.id, row]));
    const page = read.news.slice(0, limit);
    const last = read.news.length > limit ? page.at(-1) : undefined;
    const ends = page.flatMap((row) => (row.price_id === null ? [] : BigInt(row.confirmed_us)));
    return {
      page: {
        items: page.map((row) => newsOf(deps, row, shops, plans)),
        ...(last === undefined ? {} : { next_cursor: `${last.at_us}:${last.id}` }),
        ...countedUntil(ends.length === 0 ? null : ends.reduce((a, b) => (a < b ? a : b)).toString()),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "ShopNewsPage", answer.page);
}

/** One news as its buyer reads it (the contract's ShopNews). */
function newsOf(
  deps: Deps,
  row: News,
  shops: ReadonlyMap<string, BranchLine>,
  plans: ReadonlyMap<string, CampaignRow>,
): Record<string, unknown> {
  const [shop, at] = [shops.get(row.branch_id), fromMicros(row.at_us)];
  if (shop === undefined || at === null) throw new Error("shop-news: one without its shop or its time");
  const news = {
    type: row.type,
    id: row.id,
    shop: { public_id: shop.public_id, name: shop.name, zone: { id: shop.zone_id, name: shop.zone_name } },
    at: contractInstant(at),
    ...(row.more === 0 ? {} : { more: row.more }),
  };
  if (row.type === "new_plan") {
    const plan = plans.get(row.campaign_id ?? "");
    if (plan === undefined) throw new Error("shop-news: a plan that wasn't read");
    return { ...news, campaign: campaignCardOf(plan, deps) };
  }
  if (row.variant_id === null || row.published === null) throw new Error("shop-news: a product never published");
  return {
    ...news,
    variant: variantCard(row.variant_id, row.published, deps.storage),
    ...(row.type === "price_drop" ? { before_xof: row.before_xof } : { available: row.there }),
    ...(row.price_id === null ? {} : { price: shopPrice({ ...row, id: row.price_id }) }),
  };
}
