// The catalog's search, its brands and the public shop types (the contract's searchCatalog,
// listCatalogBrands and listShopTypes; cat §2.1, §3.3, §5.1, §5.2, §7; spec §5, §26; M07; ADR-041;
// T7, T9, T64, T65, T68; docs/plans/stage-2-catalog.md part 4).
//
// All three are public reads of published catalog content: `app.catalog_search` (migration 0016)
// holds one row per entry with a published version that isn't archived, from that version, kept by
// the database's triggers at each publication and archive, so a draft never reaches it. Only
// entries in an offered category are found (`app.category_offered`). With `q`, ADR-041's three steps
// rank each entry by the first it meets: an exact identifier, then every word starting a word of
// its folded text, then the French full-text configuration's stems. A result proposes and decides
// nothing (T65): no registration, price or stock is read here. The query's text is never logged
// (T68): the API's log line names the route's template alone (./app.ts).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { publicCard, versionOf, type CardEntry, type Kind, type VersionJson } from "./catalog-entries.ts";
import { fold } from "./catalog-text.ts";
import type { Deps } from "./deps.ts";
import { send } from "./respond.ts";

type Sql = postgres.Sql | postgres.TransactionSql;

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const BRAND_KEY = /^[a-z0-9]+( [a-z0-9]+)*$/u;

/** searchCatalog's and listCatalogBrands' filters (the contract's query). */
export interface Filters {
  readonly q?: string;
  readonly category_id?: string;
  readonly shop_type_id?: string;
  readonly family_id?: string;
  readonly brand?: string;
  readonly kind?: Kind;
}

/** `q` folded (`fold`, the same as `app.fold`): its words, its text, and its exact identifier form. */
interface Query {
  readonly words: readonly string[];
  readonly text: string;
  readonly identifier: string;
}

/** `q` as the steps read it; null when it folds to nothing, so finds nothing. */
function queryOf(q: string): Query | null {
  const text = fold(q);
  if (text === "") return null;
  return { words: [...new Set(text.split(" "))], text, identifier: text.replaceAll(" ", "") };
}

/** The entries a type shows: its categories with those under them, its families (published, not archived) with their variants. */
const ofShopType = (sql: Sql, shopTypeId: string) => sql`
  (s.category_id IN (SELECT c.id FROM app.category c
                     LEFT JOIN app.category up ON up.id = c.parent_id
                     JOIN app.shop_type_category t ON t.category_id IN (c.id, c.parent_id, up.parent_id)
                     WHERE t.shop_type_id = ${shopTypeId})
   OR COALESCE(s.family_id, s.entry_id) IN (SELECT t.family_id FROM app.shop_type_family t
                                            JOIN app.catalog_search f ON f.entry_id = t.family_id
                                            WHERE t.shop_type_id = ${shopTypeId}))`;

/**
 * The conditions on `s` (an `app.catalog_search` row) that `filters` set, and its rank: 0 for an
 * exact identifier, 1 for every word starting a word, 2 for the stems; 0 for all without `q`.
 */
function matching(sql: Sql, filters: Filters, query: Query | undefined) {
  const exact =
    query === undefined ? sql`false` : sql`s.identifiers OPERATOR(pg_catalog.@>) ARRAY[${query.identifier}]::text[]`;
  const starts =
    query === undefined
      ? sql`false`
      : sql`NOT EXISTS (SELECT 1 FROM pg_catalog.unnest(${query.words as string[]}::text[]) AS w (word)
                        WHERE NOT app.starts_a_word(s.words, w.word))`;
  const stems =
    query === undefined
      ? sql`false`
      : sql`s.vector OPERATOR(pg_catalog.@@) pg_catalog.plainto_tsquery('pg_catalog.french'::pg_catalog.regconfig, ${query.text})`;
  const category = filters.category_id ?? null;
  const family = filters.family_id ?? null;
  const brand = filters.brand === undefined ? null : fold(filters.brand);
  const where = sql`
    app.category_offered(s.category_id)
    AND (${query === undefined} OR ${exact} OR ${starts} OR ${stems})
    AND (${filters.kind ?? null}::text IS NULL OR s.kind = ${filters.kind ?? null})
    AND (${category}::text IS NULL OR s.category_id IN (
           SELECT c.id FROM app.category c LEFT JOIN app.category up ON up.id = c.parent_id
           WHERE ${category} IN (c.id, c.parent_id, up.parent_id)))
    AND (${family}::text IS NULL
         OR (s.family_id = ${family} AND EXISTS (SELECT 1 FROM app.catalog_search f WHERE f.entry_id = ${family})))
    AND (${brand}::text IS NULL OR s.brand_key = ${brand})
    AND ${filters.shop_type_id === undefined ? sql`true` : ofShopType(sql, filters.shop_type_id)}`;
  const rank = query === undefined ? sql`0` : sql`CASE WHEN ${exact} THEN 0 WHEN ${starts} THEN 1 ELSE 2 END`;
  return { where, rank };
}

/** How many published entries of each kind `filters` find (previewShopType counts as searchCatalog does). */
export async function countFound(sql: Sql, filters: Filters): Promise<{ families: number; variants: number }> {
  const { where } = matching(sql, filters, undefined);
  const [row] = await sql<{ families: number; variants: number }[]>`
    SELECT count(*) FILTER (WHERE s.kind = 'family')::int AS families,
           count(*) FILTER (WHERE s.kind = 'variant')::int AS variants
    FROM app.catalog_search s WHERE ${where}`;
  return row ?? { families: 0, variants: 0 };
}

interface SearchQuery extends Filters {
  readonly cursor?: string;
  readonly limit?: number;
}

/** A row of searchCatalog's statement: the total, and a page's entry (none when the page is empty). */
interface Found extends Omit<CardEntry, "id"> {
  readonly id: string | null;
  readonly rank: number;
  readonly total: number;
  readonly published: VersionJson | null;
}

/** A cursor as searchCatalog writes it: the last item's rank and id. */
function cursorOf(cursor: string): { rank: number; id: string } | null {
  const at = cursor.indexOf(":");
  const rank = cursor.slice(0, at);
  const id = cursor.slice(at + 1);
  if (at < 0 || !["0", "1", "2"].includes(rank) || !ID.test(id)) return null;
  return { rank: Number(rank), id };
}

/**
 * Published entries (searchCatalog; public): by rank, then title in French order, then id. The page,
 * its cards and its total come from one statement, so one snapshot. The cursor is the last item's
 * rank and id; its title is read again from the entry's latest published version, so the next page
 * starts where it would stand now, whatever happened to it since (archived, published again). A
 * family's card comes without its variants, which only `getCatalogEntry` lists.
 */
export async function searchCatalog(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const filters = request.query as SearchQuery;
  const limit = filters.limit ?? 20;
  const query = filters.q === undefined ? undefined : queryOf(filters.q);
  const after = filters.cursor === undefined ? undefined : cursorOf(filters.cursor);
  if (after === null) return problem(reply, "INVALID_REQUEST", { param: "cursor" });
  if (query === null) return send(reply, 200, "everyone", "CatalogEntryPage", { items: [], total: 0 });
  const answer = await deps.sql.begin(async (tx) => {
    let from: { rank: number; title: string; id: string } | null = null;
    if (after !== undefined) {
      const [row] = await tx<{ title: string }[]>`
        SELECT v.title FROM app.catalog_version v
        WHERE v.entry_id = ${after.id} AND v.state = 'published'
        ORDER BY v.number DESC LIMIT 1`;
      if (!row) return null;
      from = { rank: after.rank, title: row.title, id: after.id };
    }
    const { where, rank } = matching(tx, filters, query);
    return tx<Found[]>`
      WITH matched AS (
        SELECT s.entry_id, s.title, ${rank} AS rank FROM app.catalog_search s WHERE ${where}
      ),
      page AS (
        SELECT m.* FROM matched m
        WHERE ${from === null} OR (m.rank, m.title COLLATE app.fr, m.entry_id)
                                  > (${from?.rank ?? 0}::int, ${from?.title ?? ""}::text COLLATE app.fr,
                                     ${from?.id ?? ""}::text)
        ORDER BY m.rank, m.title COLLATE app.fr, m.entry_id
        LIMIT ${limit + 1}
      )
      SELECT t.total, p.entry_id AS id, p.rank, e.kind, e.category_id, e.family_id, false AS archived,
             published.version AS published,
             (SELECT f.title FROM app.catalog_version f WHERE f.entry_id = e.family_id AND f.state = 'published'
              ORDER BY f.number DESC LIMIT 1) AS family_title,
             NULL::text AS merged_id, NULL::text AS merged_title
      FROM (SELECT count(*)::int AS total FROM matched) t
      LEFT JOIN page p ON true
      LEFT JOIN app.catalog_entry e ON e.id = p.entry_id
      LEFT JOIN LATERAL (${versionOf(tx, tx`p.entry_id`, "published")}) published ON true
      ORDER BY p.rank, p.title COLLATE app.fr, p.entry_id
    `;
  });
  if (answer === null) return problem(reply, "INVALID_REQUEST", { param: "cursor" });
  const rows = answer.flatMap((row) =>
    row.id === null || row.published === null ? [] : [{ ...row, id: row.id, published: row.published }],
  );
  const shown = rows.slice(0, limit);
  const items = shown.flatMap((row) => {
    // An archived entry leaves the index, so `archived` is false; a family's variants aren't listed here.
    const card = publicCard(row, row.published, null);
    return card === null ? [] : [card];
  });
  const last = rows.length > limit ? shown.at(-1) : undefined;
  return send(reply, 200, "everyone", "CatalogEntryPage", {
    items,
    ...(last === undefined ? {} : { next_cursor: `${String(last.rank)}:${last.id}` }),
    total: answer[0]?.total ?? 0,
  });
}

interface BrandQuery extends Omit<Filters, "brand" | "kind"> {
  readonly cursor?: string;
  readonly limit?: number;
}

/**
 * The brands of the published variants `searchCatalog` would find with the same filters
 * (listCatalogBrands; public), grouped by their folded spelling, as the `brand` filter matches them,
 * each named by the spelling most of them use (on a tie, the first in code-point order), with their
 * count; by folded spelling, which the cursor names. A variant with no brand (generic) lists none.
 */
export async function listCatalogBrands(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const filters = request.query as BrandQuery;
  const limit = filters.limit ?? 20;
  if (filters.cursor !== undefined && !BRAND_KEY.test(filters.cursor)) {
    return problem(reply, "INVALID_REQUEST", { param: "cursor" });
  }
  const query = filters.q === undefined ? undefined : queryOf(filters.q);
  if (query === null) return send(reply, 200, "everyone", "CatalogBrandPage", { items: [] });
  const after = filters.cursor ?? null;
  const rows = await deps.sql.begin(async (tx) => {
    const { where } = matching(tx, { ...filters, kind: "variant" }, query);
    return tx<{ key: string; name: string; entries: number }[]>`
      WITH found AS (
        SELECT s.brand_key, s.brand FROM app.catalog_search s WHERE ${where} AND s.brand_key IS NOT NULL
      ),
      spelled AS (
        SELECT DISTINCT ON (brand_key) brand_key, brand
        FROM (SELECT brand_key, brand, count(*) AS uses FROM found GROUP BY brand_key, brand) spellings
        ORDER BY brand_key, uses DESC, brand COLLATE "C"
      )
      SELECT g.brand_key AS key, sp.brand AS name, g.entries
      FROM (SELECT brand_key, count(*)::int AS entries FROM found GROUP BY brand_key) g
      JOIN spelled sp ON sp.brand_key = g.brand_key
      WHERE ${after}::text IS NULL OR g.brand_key COLLATE "C" > ${after}::text COLLATE "C"
      ORDER BY g.brand_key COLLATE "C"
      LIMIT ${limit + 1}
    `;
  });
  const shown = rows.slice(0, limit);
  const last = rows.length > limit ? shown.at(-1) : undefined;
  return send(reply, 200, "everyone", "CatalogBrandPage", {
    items: shown.map((row) => ({ name: row.name, entries: row.entries })),
    ...(last === undefined ? {} : { next_cursor: last.key }),
  });
}

/**
 * Every shop type (listShopTypes; public), by name in French order, then id: its offered categories
 * and the families search shows (published, not archived, in an offered category), each by name or
 * title. A type is navigation, never a grant to see demand (T65): a type showing nothing still lists.
 */
export async function listShopTypes(deps: Deps, _request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const rows = await deps.sql.begin(
    async (tx) => tx<{ id: string; name: string; category_ids: string[]; family_ids: string[] }[]>`
      SELECT t.id, t.name,
             ARRAY(SELECT c.id FROM app.shop_type_category tc JOIN app.category c ON c.id = tc.category_id
                   WHERE tc.shop_type_id = t.id AND app.category_offered(c.id)
                   ORDER BY c.name COLLATE app.fr, c.id) AS category_ids,
             ARRAY(SELECT f.entry_id FROM app.shop_type_family tf JOIN app.catalog_search f ON f.entry_id = tf.family_id
                   WHERE tf.shop_type_id = t.id AND app.category_offered(f.category_id)
                   ORDER BY f.title COLLATE app.fr, f.entry_id) AS family_ids
      FROM app.shop_type t
      ORDER BY t.name COLLATE app.fr, t.id
    `,
  );
  return send(reply, 200, "everyone", "ShopTypeList", { items: rows.map((row) => ({ ...row })) });
}
