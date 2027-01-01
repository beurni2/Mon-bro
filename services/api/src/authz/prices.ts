// Whether a shop's daily price counts, and why one doesn't (spec §6; T1, T2, T6, T11; ADR-045;
// docs/plans/stage-3-confirm-prices.md section 1). The rule is the database's (`app.prices_shown`,
// `app.price_lines` and `app.prices_counted`, db/migrations/0050, 0056 and 0118), written once; this module is the only
// code that asks it, and no read, job, alert, reservation or count re-implements a term. Studio's check asks another
// question, whether the shop still says the amount drawn (../price-checks.ts), whatever keeps buyers from reading it.
//
// Two halves: whether a branch's prices reach buyers at all, and whether one line's price is current. The
// shop's list shows each half's word (M08), and a price counts for a buyer only when both hold. Each is asked
// for all the branches and packs a read is about at once: once for each line would cost a comparison seconds.
//
// `now` is always the server's time, as the time module sampled it (T1): no function here reads a clock.
// Each reads at the caller's statement time and takes no lock: a command that acts on the answer takes its
// locks first, in T24's order, and asks after them.

import type postgres from "postgres";
import type { Clock, ServerNow } from "../time/clock.ts";
import { pgInstant } from "../time/instants.ts";

type Tx = postgres.TransactionSql;
type Column = postgres.PendingQuery<postgres.Row[]>;

/** Why none of a branch's prices reaches buyers (the contract's PricesHiddenReason). */
export type PricesHidden = "branch_suspended" | "not_permitted" | "zone_closed" | "prices_off" | "branch_not_published";

/** A line's price: `current`, or why it isn't (the contract's PriceNotCurrentReason). */
export type PriceStanding =
  "current" | "product_unavailable" | "never_priced" | "expired" | "unavailable" | "withdrawn" | "no_free_unit";

/** The lines a read is about: branches, and packs (every one when null), as SQL arrays of ids. */
export interface Lines {
  readonly branches: Column;
  readonly variants: Column | null;
}

/** Why none of the branch's prices reaches buyers now, or null when they do. */
export async function pricesHidden(tx: Tx, branchId: string): Promise<PricesHidden | null> {
  const [row] = await tx<{ shown: PricesHidden | "shown" }[]>`
    SELECT shown FROM app.prices_shown(ARRAY[${branchId}]::app.id[])
  `;
  if (row === undefined) throw new Error("authz/prices: asked of a branch that isn't there");
  return row.shown === "shown" ? null : row.shown;
}

const asked = (tx: Tx, lines: Lines, now: ServerNow) =>
  tx`${lines.branches}::app.id[], ${lines.variants ?? tx`NULL`}::app.id[], ${pgInstant(now.epochMicroseconds)}`;

/**
 * These price lists' lines, as SQL to read from: `branch_id`, `variant_id` and `standing` (a PriceStanding)
 * for each pack a branch's list holds.
 */
export const priceLines = (tx: Tx, lines: Lines, now: ServerNow) => tx`app.price_lines(${asked(tx, lines, now)})`;

/**
 * The prices that count now among these lines, as SQL to read from: their `app.retail_quote` rows. A price the
 * shop confirmed since `now` isn't one, though the one it replaced was: a read for buyers asks through `atOneTime`.
 */
export const pricesCounted = (tx: Tx, lines: Lines, now: ServerNow) => tx`app.prices_counted(${asked(tx, lines, now)})`;

/**
 * Whether the shop said something of one of these lines after `now`, as SQL: a read at `now` that sees it is
 * from before it, and finds no price where there was one and is one.
 */
export const pricesAhead = (tx: Tx, lines: Lines, now: ServerNow) => tx`
  EXISTS (SELECT FROM app.retail_quote ahead
          WHERE ahead.branch_id = ANY(${lines.branches}::app.id[])
            AND (${lines.variants ?? tx`NULL`}::app.id[] IS NULL OR ahead.variant_id = ANY(${lines.variants ?? tx`NULL`}::app.id[]))
            AND ahead.confirmed_at > ${pgInstant(now.epochMicroseconds)})`;

/**
 * What `read` finds at `first`, a time the clock has just given; or, if a price it's about was confirmed since
 * (`ahead`), at the clock read once more, which has reached it (T1, T2): so a price confirmed as it's read isn't
 * said to have ended. With the time of what it found.
 */
export async function atOneTime<Answer extends { readonly ahead: boolean }>(
  clock: Clock,
  tx: Tx,
  first: ServerNow,
  read: (now: ServerNow) => Promise<Answer>,
): Promise<{ readonly answer: Answer; readonly now: ServerNow }> {
  const answer = await read(first);
  if (!answer.ahead) return { answer, now: first };
  const now = await clock.sample(tx);
  return { answer: await read(now), now };
}

/**
 * The packs of these lines their branch has now, new, as SQL to read from: `branch_id` and `variant_id` (a shop's own
 * page; ADR-099, FQ163). One whose price is current; or, once it has ended or before the first one, a pack the shop says
 * it has, in its list, by its last price or by the units it counts, with one free if it counts them. « Indisponible »
 * said among its prices holds for its day, as a price does, then until the shop gives a price or confirms the product in
 * its list. One Studio's check didn't find at the counter waits for the shop's next price. A pack it only listed, with no
 * word on that, isn't one; nor is any Le Prix du Jour doesn't compare: there's no price to read or to ask for.
 */
export const packsThere = (tx: Tx, lines: Lines, now: ServerNow) => tx`(
  SELECT l.branch_id, l.variant_id
  FROM ${priceLines(tx, lines, now)} l
  JOIN app.branch_product r ON r.branch_id = l.branch_id AND r.variant_id = l.variant_id
                           AND r.condition = 'new' AND r.state = 'active'
  LEFT JOIN app.retail_quote said ON said.branch_id = l.branch_id AND said.variant_id = l.variant_id
  LEFT JOIN app.branch_stock s ON s.branch_id = l.branch_id AND s.variant_id = l.variant_id AND s.condition = 'new'
  WHERE l.standing = 'current'
     OR (l.standing NOT IN ('product_unavailable', 'unavailable')
         AND (r.availability = 'available' OR said.availability = 'in_stock' OR s.free IS NOT NULL)
         AND (said.availability IS DISTINCT FROM 'unavailable' OR r.confirmed_at > said.confirmed_at)
         AND NOT EXISTS (SELECT FROM app.price_check c WHERE c.price_id = said.id AND c.outcome = 'unavailable'
                                                         AND c.recorded_at >= said.confirmed_at)
         AND (s.free IS NULL OR s.free > 0 OR s.uncovered <
              app.lapsed_units(l.branch_id, l.variant_id, 'new', ${pgInstant(now.epochMicroseconds)}))))`;

/**
 * The shop's own price of a pack at `now`, in francs, or null when it has none: one that counts, or would but for a free
 * unit (T2). Whether buyers can read the branch's prices isn't asked: it's what the shop says it sells it for (FQ175).
 */
export async function dayPrice(tx: Tx, branchId: string, variantId: string, now: ServerNow): Promise<number | null> {
  const lines = { branches: tx`ARRAY[${branchId}]`, variants: tx`ARRAY[${variantId}]` };
  const [row] = await tx<{ amount_xof: number }[]>`
    SELECT q.amount_xof::int4 AS amount_xof
    FROM ${priceLines(tx, lines, now)} l
    JOIN app.retail_quote q ON q.branch_id = l.branch_id AND q.variant_id = l.variant_id
    WHERE l.standing IN ('current', 'no_free_unit')
  `;
  return row?.amount_xof ?? null;
}

/** Whether Le Prix du Jour compares this pack now (T64; FQ108), as SQL. */
export const packCompared = (tx: Tx, variant: Column) => tx`app.pack_compared(${variant})`;

/**
 * The packs among `variantIds` Le Prix du Jour compares now, each with the number of its latest published
 * version (T64, T72; FQ108).
 */
export async function comparedPacks(tx: Tx, variantIds: readonly string[]): Promise<Map<string, number>> {
  const rows = await tx<{ id: string; number: number }[]>`
    SELECT v.id, latest.number
    FROM pg_catalog.unnest(${variantIds as string[]}::text[]) AS v (id)
    CROSS JOIN LATERAL (SELECT number FROM app.catalog_version WHERE entry_id = v.id AND state = 'published'
                        ORDER BY number DESC LIMIT 1) latest
    WHERE app.pack_compared(v.id)
  `;
  return new Map(rows.map((row) => [row.id, row.number]));
}

/**
 * Whether a branch's price of a pack stands now: it counts, or would but for a free unit (T27). A price that
 * doesn't is one a buyer can no longer take; one that does but has no unit left is short of stock, which the
 * caller says from the line it locked.
 */
export async function priceStands(tx: Tx, branchId: string, variantId: string, now: ServerNow): Promise<boolean> {
  const lines = { branches: tx`ARRAY[${branchId}]`, variants: tx`ARRAY[${variantId}]` };
  const [row] = await tx<{ stands: boolean }[]>`
    SELECT EXISTS (SELECT FROM app.prices_shown(${lines.branches}::app.id[]) b WHERE b.shown = 'shown')
       AND EXISTS (SELECT FROM ${priceLines(tx, lines, now)} l WHERE l.standing IN ('current', 'no_free_unit'))
             AS stands
  `;
  return row?.stands === true;
}

/** How many branches' prices of this pack count now, for Studio (T8: a count, naming none). */
export async function countedPrices(tx: Tx, variantId: string, now: ServerNow): Promise<number> {
  const lines = {
    branches: tx`ARRAY(SELECT q.branch_id FROM app.retail_quote q WHERE q.variant_id = ${variantId})`,
    variants: tx`ARRAY[${variantId}]`,
  };
  const [row] = await tx<{ n: number }[]>`SELECT pg_catalog.count(*)::int4 AS n FROM ${pricesCounted(tx, lines, now)}`;
  return row?.n ?? 0;
}
