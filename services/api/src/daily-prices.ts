// Le Prix du Jour as buyers and guests read it (the contract's listDailyProducts and compareDailyPrices, and
// a storefront's prices in getPublicStorefront; B04, B10, B11, B31, W03; spec §6, §18; cat §9.1; FQ51; T1, T2,
// T4, T6, T9, T11, T16, T19, T64; docs/plans/stage-3-compare.md).
//
// Public reads of prices that count now, by the one rule (./authz/prices.ts): of the zones the caller names,
// which change nothing they saved (T17), and of the shops there, each by its public page's id, its name and
// its zone alone. No price that doesn't count is answered, nor said to have been one; and nothing here reads a
// private offer, a private answer or a campaign's price (T11, T66).
//
// A count, the range and the prices under it come from one statement, so they can't disagree, each at the
// server's time the answer gives (T1). That time is read before the statement, so a shop may confirm a price
// in between: a price from later than the answer's time doesn't count, though the one it replaced did. Such a
// read is made again, at a time that has reached it (`atOneTime`).

import { ID_PATTERN } from "@monbro/contracts";
import { quoteExpiresAt } from "@monbro/domain/time";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { atOneTime, packCompared, packsThere, pricesAhead, pricesCounted, type Lines } from "./authz/prices.ts";
import { imagesField, mergedInto, variantCard, versionOf, type VersionJson } from "./catalog-entries.ts";
import { matching, queryOf } from "./catalog-search.ts";
import type { Deps } from "./deps.ts";
import { detailsBeside } from "./product-details.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

const ID = new RegExp(ID_PATTERN, "u");
const NUMBER = /^[1-9][0-9]{0,8}$/u;
/** The prices a comparison or a storefront lists; their count and range are of all of them. */
const LISTED = 100;

/** An instant's column, or an expression, as whole microseconds in text (./time/instants.ts). */
export const micros = (tx: Tx, instant: postgres.PendingQuery<postgres.Row[]>) =>
  tx`(EXTRACT(EPOCH FROM ${instant}) * 1000000)::int8::text`;

/** The prices are listed by amount, then the latest confirmation, then id (spec §6): the columns of `price`. */
export const byAmount = (tx: Tx) => tx`price.amount_xof, price.confirmed_at DESC, price.id COLLATE "C"`;

/** For each pack of `price`, a query's prices that count: its shops, the oldest confirmation, the price listed first. */
export const countedPacks = (tx: Tx) => tx`
  SELECT variant_id, pg_catalog.count(*)::int4 AS shops, pg_catalog.min(confirmed_at) AS oldest,
         (pg_catalog.array_agg(id ORDER BY ${byAmount(tx)}))[1] AS lowest_id
  FROM price GROUP BY variant_id`;

/** The branches of these zones, as the rule takes them. A zone that isn't there has none. */
export const branchesIn = (tx: Tx, zoneIds: readonly string[]) =>
  tx`ARRAY(SELECT b.id FROM app.branch b WHERE b.zone_id = ANY(${zoneIds as string[]}))`;

/** When a price confirmed at `us` stops counting (T2). */
const endOf = (us: string): string => {
  const confirmed = fromMicros(us);
  if (confirmed === null) throw new Error("daily-prices: a price without its confirmation");
  return contractInstant(quoteExpiresAt(confirmed));
};
const startOf = (us: string): string => {
  const confirmed = fromMicros(us);
  if (confirmed === null) throw new Error("daily-prices: a price without its confirmation");
  return contractInstant(confirmed);
};
/** Beside a count: when the first of the prices it counts ends, given the oldest confirmation among them. */
export const countedUntil = (oldest: string | null) => (oldest === null ? {} : { counted_until: endOf(oldest) });

/** A price as its statement gives it: the row `q` of the prices that count, its branch `b` and its zone `z`. */
export interface PriceJson {
  readonly id: string;
  readonly version: number;
  readonly amount_xof: number;
  readonly confirmed_us: string;
  readonly public_id: string;
  readonly name: string;
  readonly zone_id: string;
  readonly zone_name: string;
  readonly counted: boolean;
}
/**
 * `counted`: the branch counts the pack's stock. A price that counts on such a line has a free unit (T2), so one
 * can be reserved at it (FQ111); without a line, nobody knows.
 */
export const priceJson = (tx: Tx) => tx`
  pg_catalog.jsonb_build_object(
    'id', q.id, 'version', q.version, 'amount_xof', q.amount_xof, 'confirmed_us', ${micros(tx, tx`q.confirmed_at`)},
    'public_id', b.public_id, 'name', b.name, 'zone_id', z.id, 'zone_name', z.name,
    'counted', EXISTS (SELECT FROM app.branch_stock s
                       WHERE s.branch_id = q.branch_id AND s.variant_id = q.variant_id AND s.condition = 'new'))`;

/** The contract's DailyPrice: the shop by its public page, and nothing else of it (T9, T16). */
export const dailyPrice = (price: PriceJson): Record<string, unknown> => ({
  id: price.id,
  version: price.version,
  shop: {
    public_id: price.public_id,
    name: price.name,
    zone: { id: price.zone_id, name: price.zone_name },
  },
  amount_xof: price.amount_xof,
  confirmed_at: startOf(price.confirmed_us),
  expires_at: endOf(price.confirmed_us),
  reservable: price.counted,
});

// ---- The list (B10, B04).

interface ListQuery {
  readonly zone_id: string[];
  readonly q?: string;
  readonly category_id?: string;
  readonly cursor?: string;
  readonly limit?: number;
}

/** A followed pack as the list finds it, with the prices that count for it in the zones named. */
export interface PricedPack {
  readonly id: string;
  readonly number: number;
  readonly unpriced: boolean;
  readonly published: VersionJson;
  readonly shops: number | null;
  readonly oldest: string | null;
  readonly lowest: PriceJson | null;
}

/**
 * A cursor as listDailyProducts writes it: whether the last pack had no price, its id, and the number of the
 * version its title came from, which never changes, so the next page starts where the last one ended.
 */
function cursorOf(cursor: string): { unpriced: boolean; id: string; number: number } | null {
  const [unpriced, id, number, ...rest] = cursor.split(":");
  if (unpriced === undefined || id === undefined || number === undefined || rest.length > 0) return null;
  if (!["0", "1"].includes(unpriced) || !ID.test(id) || !NUMBER.test(number)) return null;
  return { unpriced: unpriced === "1", id, number: Number(number) };
}

/** Which followed packs a page holds: those `where` finds of `s` (`app.catalog_search`), after `after`, at most `limit`. */
interface PackPage {
  readonly zoneIds: readonly string[];
  readonly where: postgres.PendingQuery<postgres.Row[]>;
  readonly after?: { readonly unpriced: boolean; readonly title: string; readonly id: string };
  readonly limit: number;
}

/**
 * The followed packs `page` holds at `at`, in the list's order: those with a price in the zones first, then by title
 * in French order, then id; and whether a price is from later than `at` (`atOneTime`).
 */
export async function pricedPacks(
  tx: Tx,
  at: ServerNow,
  { zoneIds, where, after, limit }: PackPage,
): Promise<{ readonly packs: PricedPack[]; readonly ahead: boolean }> {
  const lines: Lines = { branches: branchesIn(tx, zoneIds), variants: tx`ARRAY(SELECT p.id FROM pack p)` };
  const rows = await tx<(Omit<PricedPack, "id"> & { readonly ahead: boolean; readonly id: string | null })[]>`
    WITH pack AS MATERIALIZED (
      SELECT s.entry_id AS id, s.title, s.number
      FROM app.daily_pack d JOIN app.catalog_search s ON s.entry_id = d.variant_id
      WHERE ${where} AND ${packCompared(tx, tx`s.entry_id`)}
    ),
    price AS MATERIALIZED (SELECT * FROM ${pricesCounted(tx, lines, at)}),
    counted AS (${countedPacks(tx)}),
    page AS (
      SELECT p.*, c.shops, c.oldest, c.lowest_id, c.variant_id IS NULL AS unpriced
      FROM pack p LEFT JOIN counted c ON c.variant_id = p.id
      WHERE ${after === undefined}
         OR (c.variant_id IS NULL, p.title COLLATE app.fr, p.id COLLATE "C")
            > (${after?.unpriced ?? false}::boolean, ${after?.title ?? ""}::text COLLATE app.fr,
               ${after?.id ?? ""}::text COLLATE "C")
      ORDER BY c.variant_id IS NULL, p.title COLLATE app.fr, p.id COLLATE "C"
      LIMIT ${limit}
    )
    SELECT a.ahead, page.id, page.number, page.unpriced, published.version AS published, page.shops,
           ${micros(tx, tx`page.oldest`)} AS oldest,
           CASE WHEN q.id IS NOT NULL THEN ${priceJson(tx)} END AS lowest
    FROM (SELECT ${pricesAhead(tx, lines, at)} AS ahead) a
    LEFT JOIN page ON true
    LEFT JOIN LATERAL (${versionOf(tx, tx`page.id`, "published")}) published ON true
    LEFT JOIN price q ON q.id = page.lowest_id
    LEFT JOIN app.branch b ON b.id = q.branch_id
    LEFT JOIN app.zone z ON z.id = b.zone_id
    ORDER BY page.unpriced, page.title COLLATE app.fr, page.id COLLATE "C"
  `;
  const packs = rows.flatMap(({ id, number, unpriced, published, shops, oldest, lowest }): PricedPack[] =>
    id === null ? [] : [{ id, number, unpriced, published, shops, oldest, lowest }],
  );
  return { packs, ahead: rows[0]?.ahead === true };
}

/** The contract's DailyProduct: the pack's card, and the shops' prices that count for it (T9, T16). */
export const dailyProduct = (pack: PricedPack, storage: Deps["storage"]): Record<string, unknown> => ({
  variant: variantCard(pack.id, pack.published, storage),
  shops: pack.shops ?? 0,
  ...(pack.lowest === null ? {} : { lowest: dailyPrice(pack.lowest) }),
  ...countedUntil(pack.oldest),
});

/** Whether the page's search in words starts now, and takes the microphone (T69; ./price-guidance.ts): anyone's answer. */
async function searchServed(tx: postgres.TransactionSql, now: ServerNow) {
  const at = pgInstant(now.epochMicroseconds);
  const [on] = await tx<{ words: boolean; voice: boolean }[]>`
    SELECT app.ai_available('ai_price_guidance', ${at}) AS words, app.ai_available('ai_voice', ${at}) AS voice`;
  const words = on?.words ?? false;
  return { words_served: words, voice_served: words && (on?.voice ?? false) };
}

/**
 * The packs Le Prix du Jour compares, with what the shops of the zones named confirmed for each (listDailyProducts;
 * B10, B04; public): those with a price first, then by title in French order, then id; found by `q` and within
 * `category_id` as searchCatalog finds them, by their family's words too (« smartphone »), so never in a category
 * Studio doesn't offer. A pack with no price that counts is listed without one, and never said to have had one. A
 * cursor that isn't one is INVALID_REQUEST.
 */
export async function listDailyProducts(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { zone_id: zoneIds, q, category_id: categoryId, cursor, limit = 20 } = request.query as ListQuery;
  const from = cursor === undefined ? undefined : cursorOf(cursor);
  if (from === null) return problem(reply, "INVALID_REQUEST", { param: "cursor" });
  const list = await deps.sql.begin(async (tx) => {
    let after: PackPage["after"];
    if (from !== undefined) {
      const [last] = await tx<{ title: string }[]>`
        SELECT title FROM app.catalog_version
        WHERE entry_id = ${from.id} AND number = ${from.number} AND kind = 'variant' AND state = 'published'`;
      if (last === undefined) return null;
      after = { ...from, title: last.title };
    }
    const query = q === undefined ? undefined : await queryOf(tx, q);
    // Words that fold to nothing find nothing (after the cursor's check, as any words).
    if (query === null) {
      const now = await deps.clock.sample(tx);
      return { packs: [], now, served: await searchServed(tx, now) };
    }
    const filters = { kind: "variant" as const, ...(categoryId === undefined ? {} : { category_id: categoryId }) };
    const { where } = matching(tx, filters, query);
    const page = { zoneIds, where, limit: limit + 1, ...(after === undefined ? {} : { after }) };
    const { answer, now } = await atOneTime(deps.clock, tx, await deps.clock.sample(tx), (at) =>
      pricedPacks(tx, at, page),
    );
    return { packs: answer.packs, now, served: await searchServed(tx, now) };
  });
  if (list === null) return problem(reply, "INVALID_REQUEST", { param: "cursor" });
  const shown = list.packs.slice(0, limit);
  const last = list.packs.length > limit ? shown.at(-1) : undefined;
  return send(reply, 200, "everyone", "DailyProductPage", {
    items: shown.map((pack) => dailyProduct(pack, deps.storage)),
    ...(last === undefined ? {} : { next_cursor: `${last.unpriced ? "1" : "0"}:${last.id}:${String(last.number)}` }),
    ...list.served,
    server_time: contractInstant(list.now.epochMicroseconds),
  });
}

// ---- The comparison (B11).

/** The comparison's row: the pack as it's published now, and the zones' prices that count, with the first listed. */
interface ComparisonRow {
  readonly ahead: boolean;
  readonly published: VersionJson;
  readonly followed: boolean;
  readonly merged_id: string | null;
  readonly merged_title: string | null;
  readonly shops: number;
  readonly lowest_xof: number | null;
  readonly highest_xof: number | null;
  readonly oldest: string | null;
  readonly prices: PriceJson[] | null;
}

/**
 * One exact pack's prices in the zones named (compareDailyPrices; B11; spec §6; public): the count and the range
 * of every one that counts, and the first hundred by amount, the latest confirmation, then id. A pack Le Prix
 * du Jour doesn't compare (never followed, archived, no longer sold new, merged into another it names) answers
 * without a price; a family, or an entry never published, NOT_FOUND, as one that isn't there (T7, T64).
 */
export async function compareDailyPrices(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { variant_id: variantId } = request.params as { variant_id: string };
  const { zone_id: zoneIds } = request.query as { zone_id: string[] };
  const found = await deps.sql.begin(async (tx) => {
    const lines: Lines = { branches: branchesIn(tx, zoneIds), variants: tx`ARRAY[${variantId}]` };
    const { answer, now } = await atOneTime(deps.clock, tx, await deps.clock.sample(tx), async (at) => {
      const [row] = await tx<ComparisonRow[]>`
        WITH price AS MATERIALIZED (SELECT * FROM ${pricesCounted(tx, lines, at)})
        SELECT ${pricesAhead(tx, lines, at)} AS ahead, published.version AS published,
               ${packCompared(tx, tx`e.id`)} AS followed, merged.merged_id, merged.merged_title,
               t.shops, t.lowest_xof, t.highest_xof, t.oldest, listed.prices
        FROM app.catalog_entry e
        JOIN LATERAL (${versionOf(tx, tx`e.id`, "published")}) published ON true
        LEFT JOIN LATERAL (${mergedInto(tx, tx`e.id`)}) merged ON true
        CROSS JOIN (
          SELECT pg_catalog.count(*)::int4 AS shops, pg_catalog.min(amount_xof)::int4 AS lowest_xof,
                 pg_catalog.max(amount_xof)::int4 AS highest_xof,
                 ${micros(tx, tx`pg_catalog.min(confirmed_at)`)} AS oldest
          FROM price
        ) t
        CROSS JOIN (
          SELECT pg_catalog.jsonb_agg(${priceJson(tx)} ORDER BY q.place) AS prices
          FROM (SELECT price.*, pg_catalog.row_number() OVER (ORDER BY ${byAmount(tx)}) AS place
                FROM price ORDER BY place LIMIT ${LISTED}) q
          JOIN app.branch b ON b.id = q.branch_id
          JOIN app.zone z ON z.id = b.zone_id
        ) listed
        WHERE e.id = ${variantId} AND e.kind = 'variant'
      `;
      return { row, ahead: row?.ahead === true };
    });
    const said = await detailsBeside(
      tx,
      (answer.row?.prices ?? []).map((price) => price.id),
      deps.storage,
    );
    return { row: answer.row, said, now };
  });
  const { row, said, now } = found;
  if (row === undefined) return problem(reply, "NOT_FOUND");
  return send(reply, 200, "everyone", "DailyPriceComparison", {
    variant: variantCard(variantId, row.published, deps.storage),
    ...imagesField(row.published, deps.storage),
    variant_version: row.published.number,
    followed: row.followed,
    ...(row.merged_id === null || row.merged_title === null
      ? {}
      : { merged_into: { id: row.merged_id, title: row.merged_title } }),
    shops: row.shops,
    ...(row.lowest_xof === null ? {} : { range: { lowest_xof: row.lowest_xof, highest_xof: row.highest_xof } }),
    // Each with what its shop says of the pack in its own words (ADR-092).
    prices: (row.prices ?? []).map((price) => {
      const details = said.get(price.id);
      return { ...dailyPrice(price), ...(details === undefined ? {} : { details }) };
    }),
    ...countedUntil(row.oldest),
    server_time: contractInstant(now.epochMicroseconds),
  });
}

// ---- A shop's own page (B31, W03).

/** A row of a storefront's prices: their count and the oldest among them, and one of those listed, if any. */
interface StorefrontRow {
  readonly ahead: boolean;
  readonly price_count: number;
  readonly oldest: string | null;
  readonly id: string | null;
  readonly variant_id: string;
  readonly published: VersionJson;
  readonly amount_xof: number;
  readonly confirmed_us: string;
}

/**
 * A branch's prices on its public page (the contract's PublicStorefrontView `prices`, `price_count` and
 * `counted_until`; spec §18): those that count now, by the comparison's own rule, so none of a branch whose
 * prices aren't shown; the latest confirmed first, then by title in French order, then id; the first hundred,
 * though the count is of all of them; with the time they were read at, the page's `server_time`.
 */
export async function storefrontPrices(
  deps: Deps,
  tx: Tx,
  branchId: string,
): Promise<{ readonly shown: Record<string, unknown>; readonly now: ServerNow }> {
  const lines: Lines = { branches: tx`ARRAY[${branchId}]`, variants: null };
  const { answer, now } = await atOneTime(deps.clock, tx, await deps.clock.sample(tx), async (at) => {
    const rows = await tx<StorefrontRow[]>`
      WITH price AS MATERIALIZED (SELECT * FROM ${pricesCounted(tx, lines, at)}),
      titled AS (
        SELECT q.id, q.variant_id, q.amount_xof, q.confirmed_at, published.version AS published,
               published.version OPERATOR(pg_catalog.->>) 'title' AS title
        FROM price q CROSS JOIN LATERAL (${versionOf(tx, tx`q.variant_id`, "published")}) published
      )
      SELECT ${pricesAhead(tx, lines, at)} AS ahead, t.price_count, t.oldest, p.id, p.variant_id,
             p.published, p.amount_xof::int4 AS amount_xof,
             ${micros(tx, tx`p.confirmed_at`)} AS confirmed_us
      FROM (SELECT pg_catalog.count(*)::int4 AS price_count, ${micros(tx, tx`pg_catalog.min(confirmed_at)`)} AS oldest
            FROM price) t
      LEFT JOIN LATERAL (
        SELECT * FROM titled
        ORDER BY confirmed_at DESC, title COLLATE app.fr, id COLLATE "C"
        LIMIT ${LISTED}
      ) p ON true
      ORDER BY p.confirmed_at DESC, p.title COLLATE app.fr, p.id COLLATE "C"
    `;
    return { rows, ahead: rows[0]?.ahead === true };
  });
  const [first] = answer.rows;
  if (first === undefined) throw new Error("daily-prices: a storefront's prices returned no row");
  return {
    shown: {
      prices: answer.rows
        .filter((row): row is StorefrontRow & { id: string } => row.id !== null)
        .map((row) => ({ variant: variantCard(row.variant_id, row.published, deps.storage), ...shopPrice(row) })),
      price_count: first.price_count,
      ...countedUntil(first.oldest),
    },
    now,
  };
}

/** A row of what a shop has: how many products, and one of those listed, if any, with its price if one counts. */
interface ProductRow {
  readonly ahead: boolean;
  readonly product_count: number;
  readonly variant_id: string | null;
  readonly published: VersionJson;
  readonly price_id: string | null;
  readonly amount_xof: number;
  readonly confirmed_us: string;
}

/**
 * What a branch has now, on its public page (the contract's PublicStorefrontView `products` and `product_count`;
 * ADR-099): the packs of `packsThere`, each with its price if that counts at `now`; those with a price first, then by
 * title in French order, then id; the first hundred, though the count is of all of them. Never how many it has (T10).
 * `ahead`: the shop said something after `now`, so the page reads again.
 */
export async function storefrontProducts(
  deps: Deps,
  tx: Tx,
  branchId: string,
  now: ServerNow,
): Promise<{ readonly shown: Record<string, unknown>; readonly ahead: boolean }> {
  const lines: Lines = { branches: tx`ARRAY[${branchId}]`, variants: null };
  const rows = await tx<ProductRow[]>`
    WITH price AS MATERIALIZED (SELECT * FROM ${pricesCounted(tx, lines, now)}),
    product AS MATERIALIZED (
      SELECT p.variant_id, published.version AS published,
             published.version OPERATOR(pg_catalog.->>) 'title' AS title,
             q.id AS price_id, q.amount_xof, q.confirmed_at
      FROM ${packsThere(tx, lines, now)} p
      CROSS JOIN LATERAL (${versionOf(tx, tx`p.variant_id`, "published")}) published
      LEFT JOIN price q ON q.variant_id = p.variant_id
    )
    SELECT ${pricesAhead(tx, lines, now)} AS ahead, t.product_count, p.variant_id, p.published, p.price_id,
           p.amount_xof::int4 AS amount_xof, ${micros(tx, tx`p.confirmed_at`)} AS confirmed_us
    FROM (SELECT pg_catalog.count(*)::int4 AS product_count FROM product) t
    LEFT JOIN LATERAL (
      SELECT * FROM product
      ORDER BY product.price_id IS NULL, title COLLATE app.fr, variant_id COLLATE "C"
      LIMIT ${LISTED}
    ) p ON true
    ORDER BY p.price_id IS NULL, p.title COLLATE app.fr, p.variant_id COLLATE "C"
  `;
  const [first] = rows;
  if (first === undefined) throw new Error("daily-prices: what a shop has returned no row");
  return {
    shown: {
      products: rows
        .filter((row): row is ProductRow & { variant_id: string } => row.variant_id !== null)
        .map((row) => ({
          variant: variantCard(row.variant_id, row.published, deps.storage),
          ...(row.price_id === null ? {} : { price: shopPrice({ ...row, id: row.price_id }) }),
        })),
      product_count: first.product_count,
    },
    ahead: first.ahead,
  };
}

/** The contract's ShopPrice: a price that counts, beside its product where the shop is known already. */
export const shopPrice = (row: {
  readonly id: string;
  readonly amount_xof: number;
  readonly confirmed_us: string;
}): Record<string, unknown> => ({
  id: row.id,
  amount_xof: row.amount_xof,
  confirmed_at: startOf(row.confirmed_us),
  expires_at: endOf(row.confirmed_us),
});
