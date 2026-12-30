// The catalog's search, its brands and the public shop types (the contract's searchCatalog,
// listCatalogBrands and listShopTypes; cat §2.1, §3.3, §5.1, §5.2, §7; spec §5, §26; M07; ADR-041;
// T7, T9, T64, T65, T68; docs/plans/stage-2-catalog.md part 4).
//
// All three are public reads of published catalog content: `app.catalog_search` (migration 0016)
// holds one row per entry with a published version that isn't archived, from that version, kept by
// the database's triggers at each publication and archive, so a draft never reaches it. Only
// entries in an offered category are found (`app.category_offered`). With `q`, ADR-041's three steps
// rank each entry by the first it meets: an exact identifier, then every word starting a word of
// its folded text, then the French full-text configuration's stems. A list of variants alone reads a
// family's words for its variants too (« savon », for a soap named by its brand), since no family is
// there to be found. The query and the brand are folded by `app.fold`, the function that folded the
// index (ADR-041: the same at write and at query).
// A result proposes and decides nothing (T65): no registration, price or stock is read here. A
// search of the whole catalog, or of a category, that finds nothing is counted for Studio, as FQ94
// lets it be (`countIfUnmet`). The query's text is never logged (T68): the API's log line names the
// route's template alone (./app.ts).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { afterReply } from "./after-reply.ts";
import { countUnmetSearch } from "./ai/unmet.ts";
import { problem } from "./answers.ts";
import { authenticate } from "./auth/sessions.ts";
import { publicCard, versionOf, type CardEntry, type Kind, type VersionJson } from "./catalog-entries.ts";
import type { Deps } from "./deps.ts";
import { send } from "./respond.ts";

type Sql = postgres.Sql | postgres.TransactionSql;

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const NUMBER = /^[1-9][0-9]{0,8}$/u;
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

/** `text` as `app.fold` folds it, the index's own folding (ADR-041). */
export async function folded(sql: Sql, text: string): Promise<string> {
  const [row] = await sql<{ text: string }[]>`SELECT app.fold(${text}) AS text`;
  return row?.text ?? "";
}

/** `q` folded by `app.fold`: its words, its text, and its exact identifier form. */
export interface Query {
  readonly words: readonly string[];
  readonly text: string;
  readonly identifier: string;
}

/** `q` as the steps read it; null when it folds to nothing, so finds nothing. */
export async function queryOf(sql: Sql, q: string): Promise<Query | null> {
  const text = await folded(sql, q);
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

/** « Huile de maïs »: folded, the grain is « mais », which the French dictionary drops as an empty word. */
const GRAIN = "mais";

/** Whether `filters` find variants alone: only a variant has a family, or a brand. */
const variantsAlone = ({ kind, family_id: family, brand }: Filters): boolean =>
  kind === "variant" || family !== undefined || brand !== undefined;

/**
 * The conditions on `s` (an `app.catalog_search` row) that `filters` set, and its rank: 0 for an
 * exact identifier, 1 for every word starting a word, 2 for the stems, with « maïs » among them; 0 for
 * all without `q`. In a list of variants alone, where no family is there to be found, a word may be the
 * family's too (« smartphone », « savon »); a family that left the index (archived) lends none.
 */
export function matching(sql: Sql, filters: Filters, query: Query | undefined) {
  const family = variantsAlone(filters);
  const exact =
    query === undefined ? sql`false` : sql`s.identifiers OPERATOR(pg_catalog.@>) ARRAY[${query.identifier}]::text[]`;
  const words = family
    ? sql`pg_catalog.concat_ws(' ', s.words, (SELECT f.words FROM app.catalog_search f WHERE f.entry_id = s.family_id))`
    : sql`s.words`;
  const startsAll = (looked: readonly string[]) =>
    sql`NOT EXISTS (SELECT 1 FROM pg_catalog.unnest(${looked as string[]}::text[]) AS w (word)
                    WHERE NOT app.starts_a_word(${words}, w.word))`;
  const starts = query === undefined ? sql`false` : startsAll(query.words);
  const vector = family
    ? sql`(s.vector OPERATOR(pg_catalog.||) COALESCE((SELECT f.vector FROM app.catalog_search f WHERE f.entry_id = s.family_id), ''::pg_catalog.tsvector))`
    : sql`s.vector`;
  const stems =
    query === undefined
      ? sql`false`
      : sql`${vector} OPERATOR(pg_catalog.@@) pg_catalog.plainto_tsquery('pg_catalog.french'::pg_catalog.regconfig, ${query.text})
          AND ${startsAll(query.words.filter((word) => word === GRAIN))}`;
  const category = filters.category_id ?? null;
  const familyId = filters.family_id ?? null;
  const brand = filters.brand ?? null;
  const where = sql`
    app.category_offered(s.category_id)
    AND (${query === undefined} OR ${exact} OR ${starts} OR ${stems})
    AND (${filters.kind ?? null}::text IS NULL OR s.kind = ${filters.kind ?? null})
    AND (${category}::text IS NULL OR s.category_id IN (
           SELECT c.id FROM app.category c LEFT JOIN app.category up ON up.id = c.parent_id
           WHERE ${category} IN (c.id, c.parent_id, up.parent_id)))
    AND (${familyId}::text IS NULL
         OR (s.family_id = ${familyId} AND EXISTS (SELECT 1 FROM app.catalog_search f WHERE f.entry_id = ${familyId})))
    AND (${brand}::text IS NULL OR s.brand_key = app.fold(${brand}))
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

/**
 * Leaves a search that found nothing to be counted for Studio (FQ94; ./ai/unmet.ts), once its answer is
 * sent: words searched in the whole catalog or a category, on their first page. One narrowed to a kind, a
 * brand, a family or a shop type counts nothing, since that nothing isn't the catalog's (Mes produits'
 * search as the shop types always asks for variants, so half-typed words never count either). The
 * operation stays public: an app session's token, which the app sends with every call, only names the account
 * to count, and is read after the answer, so the answer never depends on it.
 */
export function countIfUnmet(deps: Deps, request: FastifyRequest, filters: SearchQuery): void {
  const { q, category_id: categoryId, cursor, kind, brand, family_id: family, shop_type_id: shopType } = filters;
  if (q === undefined || [cursor, kind, brand, family, shopType].some((filter) => filter !== undefined)) return;
  if (request.headers.authorization === undefined) return;
  afterReply(request, async () => {
    const actor = (await authenticate(deps, request.headers.authorization))?.actor;
    if (actor?.kind !== "person") return;
    await countUnmetSearch(deps, {
      userId: actor.userId,
      words: q,
      ...(categoryId === undefined ? {} : { categoryId }),
    });
  });
}

/** A row of searchCatalog's statement: the total, and a page's entry (none when the page is empty). */
interface Found extends Omit<CardEntry, "id"> {
  readonly id: string | null;
  readonly rank: number;
  readonly number: number;
  readonly total: number;
  readonly published: VersionJson | null;
}

/** A cursor as searchCatalog writes it: the last item's rank, id, and the number of the version its title came from. */
function cursorOf(cursor: string): { rank: number; id: string; number: number } | null {
  const [rank, id, number, ...rest] = cursor.split(":");
  if (rank === undefined || id === undefined || number === undefined || rest.length > 0) return null;
  if (!["0", "1", "2"].includes(rank) || !ID.test(id) || !NUMBER.test(number)) return null;
  return { rank: Number(rank), id, number: Number(number) };
}

/** Where a page of entries starts: after this one, by rank, title, then id. */
interface From {
  readonly rank: number;
  readonly title: string;
  readonly id: string;
}

/** What a card says of the published entry `e`, beside its id: `published` is its latest published version, joined. */
const entryColumns = (tx: Sql) => tx`
  e.kind, e.category_id, e.family_id, false AS archived, published.version AS published,
  (SELECT f.title FROM app.catalog_version f WHERE f.entry_id = e.family_id AND f.state = 'published'
   ORDER BY f.number DESC LIMIT 1) AS family_title,
  NULL::text AS merged_id, NULL::text AS merged_title`;

/** The entries `filters` find for `query`, after `from`, at most `limit`, each with the total: a row without an entry when none is. */
function entriesFound(
  tx: postgres.TransactionSql,
  filters: Filters,
  query: Query | undefined,
  from: From | null,
  limit: number,
): Promise<Found[]> {
  const { where, rank } = matching(tx, filters, query);
  return tx<Found[]>`
    WITH matched AS (
      SELECT s.entry_id, s.title, s.number, ${rank} AS rank FROM app.catalog_search s WHERE ${where}
    ),
    page AS (
      SELECT m.* FROM matched m
      WHERE ${from === null} OR (m.rank, m.title COLLATE app.fr, m.entry_id COLLATE "C")
                                > (${from?.rank ?? 0}::int, ${from?.title ?? ""}::text COLLATE app.fr,
                                   ${from?.id ?? ""}::text COLLATE "C")
      ORDER BY m.rank, m.title COLLATE app.fr, m.entry_id COLLATE "C"
      LIMIT ${limit}
    )
    SELECT t.total, p.entry_id AS id, p.rank, p.number, ${entryColumns(tx)}
    FROM (SELECT count(*)::int AS total FROM matched) t
    LEFT JOIN page p ON true
    LEFT JOIN app.catalog_entry e ON e.id = p.entry_id
    LEFT JOIN LATERAL (${versionOf(tx, tx`p.entry_id`, "published")}) published ON true
    ORDER BY p.rank, p.title COLLATE app.fr, p.entry_id COLLATE "C"
  `;
}

/** An entry as a card reads it, with its latest published version. */
type Entry = CardEntry & { readonly published: VersionJson };
const entriesOf = (rows: readonly Found[]): (Found & Entry)[] =>
  rows.flatMap((row) =>
    row.id === null || row.published === null ? [] : [{ ...row, id: row.id, published: row.published }],
  );
/** Their cards. An archived entry leaves the index, so `archived` is false; a family's variants aren't listed here. */
const cardsOf = (entries: readonly Entry[], storage: Deps["storage"]): Record<string, unknown>[] =>
  entries.flatMap((entry) => {
    const card = publicCard(entry, entry.published, null, storage);
    return card === null ? [] : [card];
  });

/** The cards of these entries, in this order, as a search lists them; one that isn't published, or is archived, has none. */
export async function entryCards(
  tx: postgres.TransactionSql,
  ids: readonly string[],
  storage: Deps["storage"],
): Promise<Record<string, unknown>[]> {
  const entries = await tx<Entry[]>`
    SELECT e.id, ${entryColumns(tx)}
    FROM pg_catalog.unnest(${ids as string[]}::text[]) WITH ORDINALITY AS named (id, place)
    JOIN app.catalog_entry e ON e.id = named.id AND e.archived_at IS NULL
    CROSS JOIN LATERAL (${versionOf(tx, tx`e.id`, "published")}) published
    ORDER BY named.place`;
  return cardsOf(entries, storage);
}

/** A product of the catalog, and its family. */
export interface Product {
  readonly id: string;
  readonly family_id: string;
}

/**
 * What the words name, the first `limit` of it (searchListedProducts): each of the products `listed`, which these words
 * found, after its family when they name that too; then what searchCatalog lists first; then the variants found by their
 * family's words with their own (« smartphone Samsung »), which its own list leaves out.
 */
export async function entriesNamed(
  tx: postgres.TransactionSql,
  query: Query,
  listed: readonly Product[],
  limit: number,
  storage: Deps["storage"],
): Promise<Record<string, unknown>[]> {
  const families = await tx<{ id: string }[]>`
    SELECT s.entry_id AS id FROM app.catalog_search s
    WHERE s.entry_id = ANY(${listed.map((product) => product.family_id)}::text[])
      AND ${matching(tx, { kind: "family" }, query).where}`;
  const named = new Set(families.map((family) => family.id));
  const ids = new Set(listed.flatMap(({ id, family_id: family }) => (named.has(family) ? [family, id] : [id])));
  for (const filters of [{}, { kind: "variant" }] as const) {
    if (ids.size >= limit) break;
    for (const entry of entriesOf(await entriesFound(tx, filters, query, null, limit))) ids.add(entry.id);
  }
  return entryCards(tx, [...ids].slice(0, limit), storage);
}

/**
 * Published entries (searchCatalog; public): by rank, then title in French order, then id in
 * code-point order (whatever the database's locale). The page,
 * its cards and its total come from one statement, so one snapshot. The cursor is the last item's
 * rank, id and the number of the published version its title came from: a published version never
 * changes, so the next page starts where the last one ended, whatever happened to that entry since
 * (archived, published again under another title: it may then show again at its new place, and only
 * it; a family published again or archived may so move its variants, in a list of variants alone). A cursor naming no published version (a draft's, one that isn't there) is refused like one
 * that isn't a cursor. A family's card comes without its variants, which only `getCatalogEntry` lists.
 */
export async function searchCatalog(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const filters = request.query as SearchQuery;
  const limit = filters.limit ?? 20;
  const after = filters.cursor === undefined ? undefined : cursorOf(filters.cursor);
  if (after === null) return problem(reply, "INVALID_REQUEST", { param: "cursor" });
  const answer = await deps.sql.begin(async (tx) => {
    const query = filters.q === undefined ? undefined : await queryOf(tx, filters.q);
    let from: From | null = null;
    if (after !== undefined) {
      const [row] = await tx<{ title: string }[]>`
        SELECT v.title FROM app.catalog_version v
        WHERE v.entry_id = ${after.id} AND v.number = ${after.number} AND v.state = 'published'`;
      if (!row) return null;
      from = { rank: after.rank, title: row.title, id: after.id };
    }
    // A query of nothing to fold finds nothing (after the cursor's check, as any query).
    if (query === null) return [];
    return entriesFound(tx, filters, query, from, limit + 1);
  });
  if (answer === null) return problem(reply, "INVALID_REQUEST", { param: "cursor" });
  const rows = entriesOf(answer);
  const shown = rows.slice(0, limit);
  const items = cardsOf(shown, deps.storage);
  const last = rows.length > limit ? shown.at(-1) : undefined;
  if ((answer[0]?.total ?? 0) === 0) countIfUnmet(deps, request, filters);
  return send(reply, 200, "everyone", "CatalogEntryPage", {
    items,
    ...(last === undefined ? {} : { next_cursor: `${String(last.rank)}:${last.id}:${String(last.number)}` }),
    total: answer[0]?.total ?? 0,
  });
}

interface BrandQuery extends Omit<Filters, "brand" | "kind"> {
  readonly cursor?: string;
  readonly limit?: number;
}

/**
 * The brands of the published variants `searchCatalog` finds with the same filters in a list of
 * variants alone (`kind` `variant`; the contract's four filters, nothing else of the query;
 * listCatalogBrands; public), grouped by their folded
 * spelling, as the `brand` filter matches them,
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
  const after = filters.cursor ?? null;
  const rows = await deps.sql.begin(async (tx) => {
    const query = filters.q === undefined ? undefined : await queryOf(tx, filters.q);
    if (query === null) return [];
    const only: Filters = {
      ...(filters.category_id === undefined ? {} : { category_id: filters.category_id }),
      ...(filters.shop_type_id === undefined ? {} : { shop_type_id: filters.shop_type_id }),
      ...(filters.family_id === undefined ? {} : { family_id: filters.family_id }),
      kind: "variant",
    };
    const { where } = matching(tx, only, query);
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
