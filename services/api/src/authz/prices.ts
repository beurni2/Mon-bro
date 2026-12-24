// Whether a shop's daily price counts, and why one doesn't (spec §6; T1, T2, T6, T11; ADR-045;
// docs/plans/stage-3-confirm-prices.md section 1). The rule is the database's (`app.prices_shown`,
// `app.price_lines` and `app.prices_counted`, db/migrations/0050 and 0056), written once; this module is the only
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
