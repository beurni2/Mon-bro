// What shops already list, as Trouve-moi ça shows it before any request (the contract's searchListedProducts; B05;
// ADR-094; T1, T2, T4, T6, T8, T9, T11, T64, T66; docs/plans/stage-6-listed-first.md).
//
// A public read, over the prices that count now by the one rule (./authz/prices.ts), of the products the buyer's words or
// the entry they name find: the same prices as Le Prix du Jour's, under the same ids, each with its shop by its public
// page's id, its name and its zone alone. It asks nothing of any shop and writes nothing. What the buyer would pay is a
// term of this one statement: it's in no answer, no log and no event (T8). The search in words is the catalog's
// (./catalog-search.ts), and one that finds no product is counted for Studio as the catalog's own are (FQ94).
//
// The prices and their counts come from one statement at one time, as a comparison's do (./daily-prices.ts); what the
// words name, and what a shop says of its product, from the next ones.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { atOneTime, pricesAhead, pricesCounted, type Lines } from "./authz/prices.ts";
import { variantCard, versionOf, type VersionJson } from "./catalog-entries.ts";
import { countIfUnmet, entriesNamed, entryCards, matching, queryOf, type Product } from "./catalog-search.ts";
import { branchesIn, byAmount, countedUntil, dailyPrice, micros, priceJson, type PriceJson } from "./daily-prices.ts";
import type { Deps } from "./deps.ts";
import { requirementsIn, type Asked, type Kept, type RequirementInput } from "./intent-terms.ts";
import type { Refused } from "./pro.ts";
import { detailsBeside } from "./product-details.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;
type Term = postgres.PendingQuery<postgres.Row[]>;

/** The products listed; their count, and that of those above the buyer's price, are of all of them. */
const LISTED = 50;
/** The entries said to be what the words mean: enough to choose among. */
const NAMED = 5;
/** The most one amount may be (the contract's `amountXof`): a price that passes it for the quantity isn't one to pay. */
const MOST = 1_000_000_000;

interface Search {
  readonly what:
    | { readonly type: "words"; readonly words: string }
    | { readonly type: "entry"; readonly entry_id: string; readonly requirements?: readonly RequirementInput[] };
  readonly quantity: number;
  readonly max_total_xof?: number;
  readonly zone_ids: readonly string[];
}

/** What a search finds in the catalog: the products, as SQL (their ids as `id`), and the entries it names, as cards. */
interface Found {
  readonly products: Term;
  readonly named: (row: SearchRow) => Promise<Record<string, unknown>[]>;
}

/** Nothing: words that fold to none, or an entry that isn't published. */
const nothing = (tx: Tx): Found => ({
  products: tx`SELECT NULL::text AS id WHERE false`,
  named: () => Promise.resolve([]),
});

/** The products the words find, as a list of variants reads them: by their family's name too (« smartphone »). */
async function byWords(tx: Tx, words: string, storage: Deps["storage"]): Promise<Found> {
  const query = await queryOf(tx, words);
  if (query === null) return nothing(tx);
  const products = tx`SELECT s.entry_id AS id FROM app.catalog_search s WHERE ${matching(tx, { kind: "variant" }, query).where}`;
  return { products, named: ({ dearer }) => entriesNamed(tx, query, dearer ?? [], NAMED, storage) };
}

/** The entry a request names, or the one it became once merged, as SQL. */
const entryNow = (tx: Tx, entryId: string): Term =>
  tx`COALESCE((SELECT app.variant_now(v.id) FROM app.variant v WHERE v.id = ${entryId}), ${entryId})`;

/** The products of an entry, itself or each of its family's, that meet the required requirements now, as SQL. */
const meeting = (tx: Tx, entryId: string, requirements: readonly Kept[]): Term => tx`
  SELECT e.id
  FROM app.catalog_entry e
  CROSS JOIN LATERAL (SELECT cv.attributes FROM app.catalog_version cv
                      WHERE cv.entry_id = e.id AND cv.state = 'published'
                      ORDER BY cv.number DESC LIMIT 1) latest
  WHERE e.kind = 'variant' AND e.archived_at IS NULL AND ${entryNow(tx, entryId)} IN (e.id, e.family_id)
    AND app.meets_requirements(latest.attributes, ${tx.json(requirements.map((one) => ({ ...one })))})`;

/**
 * The products a request naming this entry would take (cat §8.1: the predicate's own terms on the catalog's side): the
 * exact one, or the one it became once merged; for a family, each of its products; in either case not archived, and
 * meeting the required requirements by its latest published version.
 */
async function byEntry(
  tx: Tx,
  entryId: string,
  given: readonly RequirementInput[],
  storage: Deps["storage"],
): Promise<Found | Refused> {
  const [entry] = await tx<{ id: string; kind: string; published: VersionJson }[]>`
    SELECT e.id, e.kind, published.version AS published
    FROM app.catalog_entry e
    CROSS JOIN LATERAL (${versionOf(tx, tx`e.id`, "published")}) published
    WHERE e.archived_at IS NULL AND e.id = ${entryNow(tx, entryId)}`;
  if (entry === undefined) return nothing(tx);
  const requirements = requirementsIn(given, entry.published.schema);
  if ("refusal" in requirements) return requirements;
  return {
    products: meeting(tx, entry.id, requirements),
    // An exact product that doesn't meet what's required of it isn't one a request could be for.
    named: ({ known }) =>
      entry.kind === "family" || known ? entryCards(tx, [entry.id], storage) : Promise.resolve([]),
  };
}

/** The search's row: whether the catalog has a product for it, the counts, and the products listed. */
interface SearchRow {
  readonly ahead: boolean;
  readonly known: boolean;
  readonly count: number;
  readonly above: number;
  readonly lowest_above: number | null;
  readonly oldest: string | null;
  /** Of those above the buyer's price, the first products by their lowest. */
  readonly dearer: Product[] | null;
  readonly items:
    | {
        readonly variant_id: string;
        readonly published: VersionJson;
        readonly total: number;
        readonly price: PriceJson;
      }[]
    | null;
}

/** What the shops of `body`'s zones list at `at` among the products `found`. */
async function listedAt(tx: Tx, at: ServerNow, body: Search, found: Found): Promise<SearchRow> {
  const lines: Lines = {
    branches: branchesIn(tx, body.zone_ids),
    variants: tx`ARRAY(SELECT p.id FROM pack p JOIN app.daily_pack d ON d.variant_id = p.id)`,
  };
  const [row] = await tx<SearchRow[]>`
    WITH pack AS MATERIALIZED (${found.products}),
    price AS MATERIALIZED (
      SELECT q.*, q.amount_xof::int8 * ${body.quantity}::int8 AS total
      FROM ${pricesCounted(tx, lines, at)} q
      WHERE q.amount_xof::int8 * ${body.quantity}::int8 <= ${MOST}
    ),
    within AS (SELECT price.*, price.total <= ${body.max_total_xof ?? MOST}::int8 AS fits FROM price)
    SELECT ${pricesAhead(tx, lines, at)} AS ahead, EXISTS (SELECT FROM pack) AS known,
           t.count, t.above, t.lowest_above, t.oldest, listed.items,
           (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', q.id, 'family_id', q.family_id)
                                        ORDER BY q.lowest, q.id COLLATE "C")
            FROM (SELECT e.id, e.family_id, pg_catalog.min(price.total) AS lowest
                  FROM within price JOIN app.catalog_entry e ON e.id = price.variant_id
                  WHERE NOT price.fits
                  GROUP BY e.id, e.family_id ORDER BY lowest, e.id COLLATE "C" LIMIT ${NAMED}) q) AS dearer
    FROM (
      SELECT pg_catalog.count(*) FILTER (WHERE fits)::int4 AS count,
             pg_catalog.count(*) FILTER (WHERE NOT fits)::int4 AS above,
             pg_catalog.min(total) FILTER (WHERE NOT fits)::int4 AS lowest_above,
             ${micros(tx, tx`pg_catalog.min(confirmed_at)`)} AS oldest
      FROM within
    ) t
    CROSS JOIN (
      SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'variant_id', q.variant_id, 'published', published.version, 'total', q.total, 'price', ${priceJson(tx)}
             ) ORDER BY q.place) AS items
      FROM (SELECT price.*, pg_catalog.row_number() OVER (ORDER BY ${byAmount(tx)}) AS place
            FROM within price WHERE price.fits ORDER BY place LIMIT ${LISTED}) q
      CROSS JOIN LATERAL (${versionOf(tx, tx`q.variant_id`, "published")}) published
      JOIN app.branch b ON b.id = q.branch_id
      JOIN app.zone z ON z.id = b.zone_id
    ) listed
  `;
  if (row === undefined) throw new Error("listed-products: a search returned no row");
  return row;
}

/**
 * What the shops of the zones named list now for a search, at the buyer's price or below: the first fifty by price, the
 * latest confirmation, then id, how many there are, and how many are above it with the lowest of those.
 */
export async function searchListedProducts(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as Search;
  const answered = await deps.sql.begin(async (tx) => {
    const found =
      body.what.type === "words"
        ? await byWords(tx, body.what.words, deps.storage)
        : await byEntry(tx, body.what.entry_id, body.what.requirements ?? [], deps.storage);
    if ("refusal" in found) return found;
    const { answer, now } = await atOneTime(deps.clock, tx, await deps.clock.sample(tx), (at) =>
      listedAt(tx, at, body, found),
    );
    const said = await detailsBeside(
      tx,
      (answer.items ?? []).map((item) => item.price.id),
      deps.storage,
    );
    // With nothing at the buyer's price, what a request would name.
    const matches = answer.count === 0 ? await found.named(answer) : [];
    return { row: answer, said, matches, now };
  });
  if ("refusal" in answered) return problem(reply, answered.refusal, answered.facts);
  const { row, said, matches, now } = answered;
  // A family with no product yet is one the catalog knows too: a request may name it.
  const known = row.known || matches.length > 0;
  if (body.what.type === "words" && !known) countIfUnmet(deps, request, { q: body.what.words });
  return send(reply, 200, "everyone", "ListedProducts", {
    items: (row.items ?? []).map((item) => {
      const details = said.get(item.price.id);
      return {
        variant: variantCard(item.variant_id, item.published, deps.storage),
        price: { ...dailyPrice(item.price), ...(details === undefined ? {} : { details }) },
        total_xof: item.total,
      };
    }),
    count: row.count,
    ...(row.lowest_above === null ? {} : { above: { count: row.above, lowest_total_xof: row.lowest_above } }),
    in_catalog: known,
    matches,
    ...countedUntil(row.oldest),
    server_time: contractInstant(now.epochMicroseconds),
  });
}

/** What a request being published says, for `listedDearer`. */
export interface Wish {
  readonly asked: Asked;
  readonly condition: "new" | "used" | "either";
  readonly quantity: number;
  readonly zoneIds: readonly string[];
  readonly maxTotalXof: number;
}

/**
 * Whether shops of the request's zones list what it asks for at `at`, every one above what its buyer would pay for the
 * quantity: the one thing its shops read of that amount (T8; ADR-094), and only in those words. False when none lists
 * it, for a product in the buyer's own words, and for a used one, since shops list new goods alone (FQ108).
 */
export async function listedDearer(tx: Tx, wish: Wish, at: ServerNow): Promise<boolean> {
  const { named } = wish.asked;
  if (named === null || wish.condition === "used") return false;
  const lines: Lines = {
    branches: branchesIn(tx, wish.zoneIds),
    variants: tx`ARRAY(SELECT p.id FROM pack p JOIN app.daily_pack d ON d.variant_id = p.id)`,
  };
  const [row] = await tx<{ dearer: boolean }[]>`
    WITH pack AS MATERIALIZED (${meeting(tx, named.entryId, wish.asked.requirements)})
    SELECT COALESCE(pg_catalog.min(q.amount_xof::int8 * ${wish.quantity}::int8) > ${wish.maxTotalXof}::int8, false)
             AS dearer
    FROM ${pricesCounted(tx, lines, at)} q`;
  return row?.dearer === true;
}
